// Turns spreadsheet rows into a plan (new / update / unchanged / review / invalid). Pure: the caller does all reading and writing.
import { degreeOf } from './degree.js';
import { addToIndex, createIndex, diffRow, matchRow, normName } from './matching.js';

export function yearOf(v = '') { const full = String(v).match(/(19|20)\d\d/g); if (full) return Number(full.at(-1)); const short = String(v).match(/[-/ .](\d\d)$/); return short ? 2000 + Number(short[1]) : NaN; }

export function parseRow(col, { n, row }) {
  const v = Object.fromEntries(Object.entries(col).map(([k, i]) => { const t = String(row[i] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); return [k, /^(na|n\/a|nil|-+)$/i.test(t) ? '' : t]; }));
  for (const k of ['name', 'completed', 'scroll', 'email', 'phone', 'reg', 'roll', 'linkedin', 'branch', 'father']) v[k] ??= '';
  const errors = [], missing = [], warnings = [], y = yearOf(v.completed) || yearOf(v.scroll);
  const degree = degreeOf(v.degree);
  if (degree === null) errors.push(`invalid JUIT degree level "${v.degree}": use BTech, MTech, PhD, Not Applicable or Needs Review`);
  v.degree = degree ?? '';
  if (!v.name) { errors.push('missing name'); missing.push('name'); }
  if (!(y >= 1960 && y <= 2100)) { errors.push('missing or invalid completion year'); if (!v.completed && !v.scroll) missing.push('completion year'); }
  const email = (v.email.match(/[^\s,;/]+@[^\s,;/]+\.[a-z]+/i)?.[0] || '').toLowerCase();
  if (v.email && !email) warnings.push(`email not recognised: "${v.email}"`);
  const rawPhone = v.phone.split(/[,;/]/)[0].trim(), digits = rawPhone.replace(/\D/g, '');
  const phoneOk = /^\+?[\d\s().-]{7,20}$/.test(rawPhone) && digits.length >= 7 && digits.length <= 15;
  if (rawPhone && !phoneOk) warnings.push(`phone number not valid: "${rawPhone}"`);
  const link = /^(www\.)?linkedin\.com\//i.test(v.linkedin) ? `https://${v.linkedin}` : v.linkedin, linkedin = /^https:\/\/\S+$/.test(link) ? link : '';
  if (v.linkedin && !linkedin) warnings.push('LinkedIn link ignored: it must start with https://');
  return { n, v, y, email, phone: phoneOk ? rawPhone : '', reg: v.reg.toLowerCase(), linkedin, errors, missing, warnings };
}

/** The shape the matcher and the diff work with. */
export const identity = (p) => ({ name: p.v.name, year: p.y, email: p.email, phone: p.phone, reg: p.reg, department: p.v.branch, city: p.v.city, country: p.v.country, role: p.v.role, company: p.v.company, study: p.v.study, degree: p.v.degree, linkedin: p.linkedin, industry: p.v.industry, roll: p.v.roll, father: p.v.father, admitted: p.v.admitted, course: p.v.course, scroll: p.v.scroll });

/**
 * @param existing records currently stored (identity shape plus id and status)
 * @returns one entry per row, in file order. Nothing is written.
 */
export function planImport(sheet, existing, { mode = 'insert', decisions = {} } = {}) {
  const parsed = sheet.rows.map((e) => parseRow(sheet.col, e));
  const nameKey = (p) => `${normName(p.v.name)}|${p.y}`;
  const namesakes = new Map();
  for (const p of parsed) namesakes.set(nameKey(p), (namesakes.get(nameKey(p)) || 0) + 1);
  const index = createIndex(existing), byId = new Map(existing.map((r) => [r.id, r]));
  const inFile = new Map(), claimed = new Map();

  return parsed.map((p) => {
    const a = { ...p, status: 'invalid', action: 'skip', target: null, candidates: [], changes: [], notes: [...p.errors] };
    if (p.errors.length) return a;
    const keys = [p.email && ['email', `e:${p.email}`], p.reg && ['registration number', `r:${p.reg}`]].filter(Boolean);
    for (const [label, key] of keys) if (inFile.has(key)) { a.notes.push(`same ${label} as row ${inFile.get(key)} in this file`); return a; }
    for (const [, key] of keys) inFile.set(key, p.n);

    const row = identity(p);
    const m = matchRow(row, index, { namesakeInFile: namesakes.get(nameKey(p)) > 1 });
    a.candidates = m.candidates.filter((c) => c.id);
    const review = (why) => { a.status = 'review'; a.notes.push(why); };
    if (m.status === 'new') a.status = 'new';
    else if (m.status === 'review') review(m.why);
    else if (!m.target.id) review(`looks like row ${m.target.row} of this file`);
    else if (claimed.has(m.target.id)) review(`row ${claimed.get(m.target.id)} already updates this record`);
    else {
      claimed.set(m.target.id, p.n);
      a.target = m.target.id;
      a.changes = diffRow(row, m.target);
      if (!a.changes.length) a.status = 'unchanged';
      else if (mode === 'update') a.status = 'update';
      else review('matches an existing record; choose update mode to change it');
    }

    const d = decisions[p.n];
    if (a.status === 'new') a.action = d?.action === 'skip' ? 'skip' : 'new';
    else if (a.status === 'update') a.action = d?.action === 'skip' ? 'skip' : 'update';
    else if (a.status === 'unchanged') a.action = 'none';
    else if (d?.action === 'new') a.action = 'new';
    // A manual match is honoured only for a record that was offered for this row.
    else if (d?.action === 'update' && a.candidates.some((c) => c.id === d.alumniId) && byId.has(d.alumniId) && (claimed.get(d.alumniId) ?? p.n) === p.n) {
      claimed.set(d.alumniId, p.n);
      a.target = d.alumniId;
      a.changes = diffRow(row, byId.get(d.alumniId));
      a.action = a.changes.length ? 'update' : 'none';
    }
    // Remember new people so that a repeat later in the same file is noticed.
    if (a.action === 'new') addToIndex(index, { ...row, id: null, row: p.n });
    return a;
  });
}

export const countPlan = (plan) => {
  const n = (st) => plan.filter((r) => r.status === st).length;
  return { total: plan.length, new: n('new'), update: n('update'), unchanged: n('unchanged'), review: n('review'), invalid: n('invalid'), missing: plan.filter((r) => r.missing.length).length, warnings: plan.filter((r) => r.warnings.length).length };
};
