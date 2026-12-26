// Decides which existing record (if any) an imported row belongs to. Pure functions: no database, no I/O.
// Principle: a wrong merge is worse than a manual review, so anything doubtful is returned as "review".

export const normName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const normPhone = (s) => { const d = String(s ?? '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };
const low = (s) => String(s ?? '').trim().toLowerCase();

const keysOf = (r) => ({
  name: normName(r.name) ? `${normName(r.name)}|${r.year}` : '',
  email: low(r.email), phone: normPhone(r.phone), reg: low(r.reg),
});

export function createIndex(records = []) {
  const index = { name: new Map(), email: new Map(), phone: new Map(), reg: new Map() };
  for (const r of records) addToIndex(index, r);
  return index;
}
export function addToIndex(index, record) {
  for (const [kind, key] of Object.entries(keysOf(record))) {
    if (!key) continue;
    const list = index[kind].get(key) ?? [];
    if (!list.includes(record)) list.push(record);
    index[kind].set(key, list);
  }
}

const differs = (a, b) => Boolean(low(a) && low(b) && normName(a) !== normName(b));
const agrees = (a, b) => Boolean(low(a) && low(b) && normName(a) === normName(b));
// Signals that two entries with the same name and batch may be different people.
const conflicts = (row, r) => ['department', 'father', 'roll'].filter((k) => differs(row[k], r[k]));
const supports = (row, r) => ['department', 'father', 'roll'].some((k) => agrees(row[k], r[k]));

/**
 * @param row   { name, year, email, phone, reg, department, father, roll }
 * @param index from createIndex()
 * @param namesakeInFile true when another row of the same file has this name and batch
 * @returns { status: 'new'|'matched'|'review', target, candidates, why }
 */
export function matchRow(row, index, { namesakeInFile = false } = {}) {
  const k = keysOf(row);
  const hits = Object.fromEntries(Object.keys(index).map((kind) => [kind, (k[kind] && index[kind].get(k[kind])) || []]));
  const labels = { email: 'same email', reg: 'same registration number', phone: 'same phone', name: 'same name and batch' };
  const all = new Map();
  for (const kind of Object.keys(labels)) for (const r of hits[kind]) {
    if (!all.has(r)) all.set(r, []);
    all.get(r).push(labels[kind]);
  }
  const candidates = [...all].map(([r, reasons]) => ({ id: r.id, name: r.name, batch: r.year, reasons }));
  const done = (status, why, target = null) => ({ status, why, target, candidates });
  if (!candidates.length) return done('new', '');

  const contactHit = (r) => hits.email.includes(r) || hits.phone.includes(r);
  let chosen;
  if (hits.reg.length) {
    if (hits.reg.length > 1) return done('review', 'several records share this registration number');
    chosen = hits.reg[0];
    const sameName = hits.name.includes(chosen) || normName(chosen.name) === normName(row.name);
    const sameYear = Number(chosen.year) === Number(row.year);
    if (!(sameName && sameYear) && !((sameName || sameYear) && contactHit(chosen))) return done('review', 'registration number matches, but the name or batch does not');
  } else {
    // A different registration number means a different person.
    const pool = hits.name.filter((r) => !(k.reg && r.reg && low(r.reg) !== k.reg));
    if (!pool.length) {
      if (hits.email.length || hits.phone.length) return done('review', 'the email or phone belongs to a record with a different name or batch');
      return done('new', '');
    }
    const backed = pool.filter(contactHit);
    if (backed.length > 1) return done('review', 'more than one record with this name has this contact');
    if (backed.length === 1) [chosen] = backed;
    else {
      const open = pool.filter((r) => !conflicts(row, r).length);
      if (!open.length) return done('review', `same name and batch, but ${conflicts(row, pool[0]).join(' and ')} differs`);
      if (open.length > 1) return done('review', 'several people share this name and batch');
      if ((pool.length > 1 || namesakeInFile) && !supports(row, open[0])) return done('review', 'several people share this name and batch');
      [chosen] = open;
    }
  }
  if (hits.email.some((r) => r !== chosen)) return done('review', 'this email is already on another record');
  if (hits.phone.some((r) => r !== chosen) && !hits.phone.includes(chosen)) return done('review', 'this phone number is already on another record');
  if (chosen.status === 'archived') return done('review', 'the matching record is archived');
  if (chosen.unreadable) return done('review', 'the stored private data of the matching record cannot be read');
  return done('matched', '', chosen);
}

// Fields an import may change, in the order they are shown. Name and batch identify the person and are never overwritten.
export const UPDATABLE = ['email', 'phone', 'department', 'city', 'country', 'role', 'company', 'study', 'degree', 'linkedin', 'industry', 'reg', 'roll', 'father', 'admitted', 'course', 'scroll'];

/** Blank cells never appear here, so they can never erase a stored value. */
export function diffRow(row, record) {
  const same = { email: (a, b) => low(a) === low(b), phone: (a, b) => normPhone(a) === normPhone(b), reg: (a, b) => low(a) === low(b), department: (a, b) => normName(a) === normName(b) };
  return UPDATABLE.flatMap((field) => {
    const to = String(row[field] ?? '').trim(), from = String(record[field] ?? '').trim();
    if (!to || (same[field] ? same[field](from, to) : from === to)) return [];
    return [{ field, from, to }];
  });
}
