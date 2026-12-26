// Shared by the command line and the admin screen. New records are always drafts.
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { pool } from './pool.js';
import { decrypt, encrypt, lookup, slugify } from './crypto.js';
import { parseRow, planImport } from '../lib/import-plan.js';
export const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
export const MAX_ROWS = 20000;
async function readRows(buffer) {
  if (buffer.subarray(0, 2).toString() !== 'PK') return parse(buffer, { bom: true, relax_column_count: true, trim: true });
  const book = new ExcelJS.Workbook(); await book.xlsx.load(buffer);
  const rows = [], sheet = book.worksheets[0];
  sheet?.eachRow({ includeEmpty: true }, (row) => rows.push(Array.from({ length: sheet.columnCount }, (_, i) => {
    const c = row.getCell(i + 1);
    return String(c.value instanceof Date ? c.value.toISOString().slice(0, 10) : c.hyperlink && /linkedin/i.test(c.hyperlink) ? c.hyperlink : c.text ?? '').trim();
  })));
  return rows;
}
// Columns are found by their heading, so their order does not matter.
export const headings = { name: /^(name of (the )?student|student name|full name|name)$/, father: /^father/, reg: /^reg/, roll: /^roll/, admitted: /^academic year/, course: /^course/, branch: /^(branch|department)/,
  completed: /^(date of completion|pass ?out)/, scroll: /^scroll/, email: /^(?!.*(father|mother|parent|guardian)).*e[- ]?mail/, phone: /^(?!.*(father|mother|parent|guardian))(.*(mob|phone|whats ?app|contact ?(no|num))|contact$)/, city: /^city/, country: /^country/, role: /^designation/, company: /^company/, industry: /^industry/, linkedin: /^linked ?in/, study: /^higher/, degree: /^juit degree/, source: /^source/ };
const bad = (message) => Object.assign(new Error(message), { userError: true });
const find = (row, re) => row.findIndex((h) => re.test(String(h).trim().toLowerCase().replace(/\s+/g, ' ')));
export async function readSheet(buffer, map = {}) {
  const all = await readRows(buffer).catch(() => { throw bad('That file could not be read. Use .xlsx or CSV.'); });
  const start = all.slice(0, 10).findIndex((row) => find(row, headings.name) >= 0);
  if (start < 0) throw bad('No heading row found. The sheet needs a column called "Name of Student".');
  const headers = all[start];
  // Every chosen column is checked before anything is read: it must be a known field and a column that exists.
  for (const [field, n] of Object.entries(map)) {
    if (!(field in headings)) throw bad(`"${field}" is not a field this import knows.`);
    if (!Number.isInteger(n) || n < -1 || n >= headers.length) throw bad(`The column chosen for "${field}" does not exist in this file.`);
  }
  const col = Object.fromEntries(Object.entries(headings).map(([k, re]) => [k, Number.isInteger(map[k]) ? map[k] : find(headers, re)]));
  if (col.name < 0) throw bad('Choose the column that holds the name.');
  if (col.completed < 0 && col.scroll < 0) throw bad('The sheet needs "Date of completion of the course", "Scroll Year" or "Pass Out Year".');
  const rows = all.slice(start + 1).map((row, i) => ({ n: start + i + 2, row })).filter((r) => r.row.some(Boolean));
  if (rows.length > MAX_ROWS) throw bad(`Too many rows (${rows.length}). Split the file into parts of ${MAX_ROWS} rows or fewer.`);
  return { headers, col, rows };
}
const LABELS = { father: "Father's name", reg: 'Registration no.', roll: 'Roll no.', admitted: 'Academic year', course: 'Course', scroll: 'Scroll year' };
// The private record is an object, or a list of pairs after a merge.
const pairs = (r) => (Array.isArray(r) ? r : Object.entries(r ?? {}));

// One query for the whole file, so 2,000 rows do not mean 2,000 searches.
async function loadExisting(db) {
  const { rows } = await db.query(`SELECT a.id,a.full_name,a.graduation_year,a.status,a.city,a.country,a.designation,a.company,a.higher_education,a.juit_degree_level,a.linkedin_url,a.industry,d.name AS department,c.email_ciphertext,c.phone_ciphertext,c.student_record
    FROM alumni a LEFT JOIN departments d ON d.id=a.department_id LEFT JOIN alumni_contacts c ON c.alumni_id=a.id`);
  return rows.map((r) => {
    const out = { id: r.id, name: r.full_name, year: r.graduation_year, status: r.status, department: r.department, city: r.city, country: r.country, role: r.designation, company: r.company, study: r.higher_education, degree: r.juit_degree_level, linkedin: r.linkedin_url, industry: r.industry };
    try {
      if (r.email_ciphertext) out.email = decrypt(r.email_ciphertext);
      if (r.phone_ciphertext) out.phone = decrypt(r.phone_ciphertext);
      const record = new Map(pairs(r.student_record ? JSON.parse(decrypt(r.student_record)) : {}));
      for (const [field, label] of Object.entries(LABELS)) out[field] = record.get(label) ?? '';
    } catch { out.unreadable = true; }
    return out;
  });
}
async function departmentId(db, name) {
  if (!name) return null;
  return (await db.query('SELECT id FROM departments WHERE lower(name)=lower($1)', [name])).rows[0]?.id
    ?? (await db.query('INSERT INTO departments(name) VALUES($1) RETURNING id', [name])).rows[0].id;
}
async function insertRow(db, a) {
  const { v } = a;
  const made = await db.query('INSERT INTO alumni(slug,full_name,graduation_year,city,country,designation,company,linkedin_url,higher_education,source_reference,department_id,industry,juit_degree_level) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id', [slugify(v.name), v.name, a.y, v.city, v.country, v.role, v.company, a.linkedin || null, v.study, `Row ${a.n}; ${v.source ?? ''}`, await departmentId(db, v.branch), v.industry, v.degree || 'Needs Review']);
  const record = Object.entries(LABELS).map(([field, label]) => [label, field === 'reg' ? v.reg : v[field]]).filter(([, x]) => x);
  // Private details are stored encrypted, away from the public record.
  await db.query('INSERT INTO alumni_contacts(alumni_id,email_ciphertext,email_lookup_hash,phone_ciphertext,phone_lookup_hash,student_record,reg_hash) VALUES($1,$2,$3,$4,$5,$6,$7)', [made.rows[0].id, a.email ? encrypt(a.email) : null, a.email ? lookup(a.email) : null, a.phone ? encrypt(a.phone) : null, a.phone ? lookup(a.phone) : null, record.length ? encrypt(JSON.stringify(Object.fromEntries(record))) : null, a.reg ? lookup(a.reg) : null]);
}
// Only the fields listed in a.changes are written. The previous values are kept (encrypted) so an import can be undone.
async function updateRow(db, a, jobId) {
  const to = Object.fromEntries(a.changes.map((c) => [c.field, c.to]));
  const before = (await db.query(`SELECT to_jsonb(a) AS alumni, c.email_ciphertext,c.email_lookup_hash,c.phone_ciphertext,c.phone_lookup_hash,c.student_record,c.reg_hash, c.alumni_id IS NOT NULL AS had_contact
    FROM alumni a LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE a.id=$1 FOR UPDATE OF a`, [a.target])).rows[0];
  if (!before) throw Object.assign(new Error('Record no longer exists'), { code: 'GONE' });
  if (jobId) await db.query('INSERT INTO import_changes(job_id,alumni_id,before) VALUES($1,$2,$3)', [jobId, a.target, encrypt(JSON.stringify(before))]);
  const columns = { city: 'city', country: 'country', role: 'designation', company: 'company', study: 'higher_education', degree: 'juit_degree_level', linkedin: 'linkedin_url', industry: 'industry' };
  const set = Object.entries(columns).filter(([f]) => to[f]).map(([f, column]) => [column, to[f]]);
  if (to.department) set.push(['department_id', await departmentId(db, to.department)]);
  // Column names come from the fixed list above, never from the file.
  await db.query(`UPDATE alumni SET ${set.map(([column], i) => `${column}=$${i + 2},`).join('')}updated_at=now() WHERE id=$1`, [a.target, ...set.map(([, value]) => value)]);
  const privateFields = Object.keys(LABELS).filter((f) => to[f]);
  if (!to.email && !to.phone && !privateFields.length) return;
  let record = null;
  if (privateFields.length) {
    const map = new Map(pairs(before.student_record ? JSON.parse(decrypt(before.student_record)) : {}));
    for (const f of privateFields) map.set(LABELS[f], to[f]);
    record = encrypt(JSON.stringify(Object.fromEntries(map)));
  }
  const email = to.email?.toLowerCase(), phone = to.phone;
  await db.query(`INSERT INTO alumni_contacts(alumni_id,email_ciphertext,email_lookup_hash,phone_ciphertext,phone_lookup_hash,student_record,reg_hash) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (alumni_id) DO UPDATE SET email_ciphertext=coalesce(EXCLUDED.email_ciphertext,alumni_contacts.email_ciphertext),email_lookup_hash=coalesce(EXCLUDED.email_lookup_hash,alumni_contacts.email_lookup_hash),phone_ciphertext=coalesce(EXCLUDED.phone_ciphertext,alumni_contacts.phone_ciphertext),phone_lookup_hash=coalesce(EXCLUDED.phone_lookup_hash,alumni_contacts.phone_lookup_hash),student_record=coalesce(EXCLUDED.student_record,alumni_contacts.student_record),reg_hash=coalesce(EXCLUDED.reg_hash,alumni_contacts.reg_hash),updated_at=now()`,
  [a.target, email ? encrypt(email) : null, email ? lookup(email) : null, phone ? encrypt(phone) : null, phone ? lookup(phone) : null, record, to.reg ? lookup(to.reg.toLowerCase()) : null]);
}
const skipReason = (a) => a.status === 'review' ? `needs review (${a.notes.join('; ')})${a.candidates.length ? `: ${a.candidates.map((c) => `${c.name} (${c.batch})`).join(', ')}` : ''}; not imported`
  : a.notes.join('; ') || 'skipped by choice';
// apply=false only analyses. apply=true also writes, one savepoint per row so one bad row cannot break the rest.
export async function runImport(db, sheet, { mode = 'insert', decisions = {}, apply = false, jobId = null, onProgress } = {}) {
  const rows = planImport(sheet, await loadExisting(db), { mode, decisions });
  const report = [], skipped = [];
  let added = 0, updated = 0, unchanged = 0, review = 0, failed = 0;
  for (const [i, a] of rows.entries()) {
    for (const w of a.warnings) report.push({ row: a.n, level: 'warning', message: w });
    if (a.action === 'none') unchanged++;
    else if (a.action === 'skip') {
      const message = skipReason(a);
      if (a.status === 'review') review++;
      skipped.push(`Row ${a.n}: ${message}`); report.push({ row: a.n, level: a.status === 'review' ? 'review' : 'skipped', message });
    } else if (apply) {
      await db.query('SAVEPOINT r');
      try { if (a.action === 'new') { await insertRow(db, a); added++; } else { await updateRow(db, a, jobId); updated++; } await db.query('RELEASE SAVEPOINT r'); }
      catch (e) { await db.query('ROLLBACK TO SAVEPOINT r'); failed++; report.push({ row: a.n, level: 'failed', message: `could not be saved (${e.code || 'database error'})` }); }
    }
    if (apply && onProgress && (i + 1) % 25 === 0) await onProgress(i + 1);
  }
  return { rows, report, added, updated, unchanged, review, failed, skipped };
}
// Command line and one-shot use. commit=false runs everything and rolls it back.
export async function importFile(buffer, { commit, adminId = null, mode = 'insert', map = {}, fileName = 'command line' }) {
  const sheet = await readSheet(buffer, map), db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(70011)'); // the same lock as the admin screen, so two imports cannot create the same person
    const job = (await db.query(`INSERT INTO import_jobs(file_name,admin_id,mode,status,total_rows,file_hash) VALUES($1,$2,$3,'completed',$4,$5) RETURNING id`, [fileName, adminId, mode, sheet.rows.length, sha256(buffer)])).rows[0];
    const r = await runImport(db, sheet, { mode, apply: true, jobId: job.id });
    await db.query(`UPDATE import_jobs SET added=$2,updated=$3,unchanged=$4,review=$5,skipped=$6,failed_rows=$7,report=$8,completed_at=now() WHERE id=$1`, [job.id, r.added, r.updated, r.unchanged, r.review, JSON.stringify(r.skipped), r.failed, JSON.stringify(r.report)]);
    await db.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,metadata) VALUES($1,'import','alumni',$2)`, [adminId, { added: r.added, updated: r.updated, unchanged: r.unchanged, skipped: r.skipped.length }]);
    await db.query(commit ? 'COMMIT' : 'ROLLBACK');
    return { jobId: commit ? job.id : null, added: r.added, updated: r.updated, unchanged: r.unchanged, review: r.review, failed: r.failed, skipped: r.skipped, headers: sheet.headers, mapping: sheet.col };
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}
