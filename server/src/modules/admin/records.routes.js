import { DEGREES } from '../../lib/degree.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { decrypt, encrypt, lookup, slugify } from '../../db/crypto.js';
export const recordsRouter = Router();
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const denied = (res) => res.status(403).json({ message: 'You do not have permission for this.' });
const text = z.string().trim().max(200);
const schema = z.object({ full_name: text.min(2), graduation_year: z.coerce.number().int().min(1960).max(2100), city: text, country: text, industry: text, designation: text, company: text, higher_education: text, juit_degree_level: z.enum(DEGREES).optional(),
  linkedin_url: z.union([z.literal(''), z.string().url().startsWith('https://')]), department_id: z.union([z.literal(''), z.string().uuid()]), status: z.enum(['draft', 'published', 'archived']), consent: z.boolean(), biography: z.string().max(3000).default('') });
const details = z.array(z.object({ kind: z.enum(['education', 'experience', 'skill', 'certification', 'achievement', 'link']), title: text.min(1), organisation: text.default(''), start_year: z.coerce.number().int().min(0).max(2100).nullish(), end_year: z.coerce.number().int().min(0).max(2100).nullish() })).max(100);
const audit = (req, action, id) => pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,$2,'alumni',$3,$4)`, [req.adminId, action, id, req.ip]);
recordsRouter.post('/', wrap(async (req, res) => {
  if (!req.can('alumni.create')) return denied(res);
  const p = z.object({ full_name: text.min(2), graduation_year: schema.shape.graduation_year, juit_degree_level: schema.shape.juit_degree_level }).safeParse(req.body);
  if (!p.success) return res.status(422).json({ message: 'Enter a name and graduation year.' });
  const { id } = (await pool.query('INSERT INTO alumni(slug,full_name,graduation_year,juit_degree_level) VALUES($1,$2,$3,$4) RETURNING id', [slugify(p.data.full_name), p.data.full_name, p.data.graduation_year, p.data.juit_degree_level ?? 'Needs Review'])).rows[0];
  await audit(req, 'alumni.create', id); res.json({ id });
}));
export const cols = `(SELECT name FROM departments d WHERE d.id=alumni.department_id) AS department,id,full_name,graduation_year,city,country,industry,designation,company,higher_education,juit_degree_level,linkedin_url,department_id,status,public_profile_consent AS consent,biography,(SELECT count(*)::int*100/9 FROM unnest(ARRAY[city,country,designation,company,higher_education,linkedin_url,biography,department_id::text,graduation_year::text]) v WHERE nullif(v,'') IS NOT NULL) AS complete`;
const withAudit = (req, action, id, meta) => pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,metadata,ip_address) VALUES($1,$2,'alumni',$3,$4,$5)`, [req.adminId, action, id, meta, req.ip]);
recordsRouter.param('id', (req, res, next, id) => /^[0-9a-f-]{36}$/i.test(id) ? next() : res.status(404).json({ message: 'Not found.' }));
// Every stored column is returned, so fields added later appear without code changes.
recordsRouter.get('/:id/profile', wrap(async (req, res) => {
  if (!req.can('alumni.read')) return denied(res);
  const id = [req.params.id];
  const all = (await pool.query('SELECT * FROM alumni WHERE id=$1', id)).rows[0];
  if (!all) return res.status(404).json({ message: 'Not found.' });
  const data = { ...all, ...(await pool.query(`SELECT ${cols} FROM alumni WHERE id=$1`, id)).rows[0] };
  data.details = (await pool.query('SELECT kind,title,organisation,start_year,end_year FROM alumni_details WHERE alumni_id=$1 ORDER BY id', id)).rows;
  const can = { email: req.can('contacts.email.read'), phone: req.can('contacts.phone.read'), record: req.can('alumni.contact.read') };
  if (can.email || can.phone || can.record) {
    const c = (await pool.query('SELECT email_ciphertext,phone_ciphertext,student_record FROM alumni_contacts WHERE alumni_id=$1', id)).rows[0];
    const open = (b) => { try { return b ? decrypt(b) : ''; } catch { return '(cannot decrypt)'; } };
    if (can.email) data.email = open(c?.email_ciphertext);
    if (can.phone) data.phone = open(c?.phone_ciphertext);
    if (can.record && c?.student_record) { try { data.record = JSON.parse(open(c.student_record)); } catch { data.record = {}; } }
    await withAudit(req, 'contact.read', req.params.id, {});
  }
  res.set('Cache-Control', 'no-store').json({ data, canEdit: req.can('alumni.update') });
}));
recordsRouter.get('/:id/details', wrap(async (req, res) => {
  if (!req.can('alumni.read')) return denied(res);
  res.json({ data: (await pool.query('SELECT kind,title,organisation,start_year,end_year FROM alumni_details WHERE alumni_id=$1 ORDER BY id', [req.params.id])).rows });
}));
recordsRouter.post('/:id/details', wrap(async (req, res) => {
  if (!req.can('alumni.update')) return denied(res);
  const p = details.safeParse(req.body?.items);
  if (!p.success) return res.status(422).json({ message: 'Every entry needs a title. Years must be numbers.' });
  if (p.data.some((x) => x.kind === 'link' && !/^https:\/\/\S+$/.test(x.title))) return res.status(422).json({ message: 'Links must start with https://' });
  // One statement, so the old entries are replaced all together or not at all.
  await pool.query(`WITH gone AS (DELETE FROM alumni_details WHERE alumni_id=$1) INSERT INTO alumni_details(alumni_id,kind,title,organisation,start_year,end_year) SELECT $1,kind,title,organisation,nullif(start_year,0),nullif(end_year,0) FROM jsonb_to_recordset($2::jsonb) AS t(kind text,title text,organisation text,start_year int,end_year int)`, [req.params.id, JSON.stringify(p.data)]);
  await audit(req, 'alumni.details', req.params.id); res.json({ ok: true });
}));
// Possible duplicates, for a person to review. Nothing is ever merged automatically.
recordsRouter.get('/duplicates', wrap(async (req, res) => {
  if (!req.can('alumni.read')) return denied(res);
  const one = (p) => `json_build_object('id',${p}.id,'full_name',${p}.full_name,'graduation_year',${p}.graduation_year,'company',${p}.company,'designation',${p}.designation,'city',${p}.city,'country',${p}.country,'status',${p}.status,'complete',(SELECT count(*)::int*10 FROM unnest(ARRAY[${p}.city,${p}.country,${p}.designation,${p}.company,${p}.higher_education,${p}.linkedin_url,${p}.biography,${p}.profile_image_url,${p}.department_id::text]) v WHERE nullif(v,'') IS NOT NULL))`;
  const { rows } = await pool.query(`SELECT * FROM (SELECT greatest(a.updated_at,b.updated_at) AS recent, ${one('a')} AS a, ${one('b')} AS b, array_remove(ARRAY[CASE WHEN lower(a.full_name)=lower(b.full_name) AND a.graduation_year=b.graduation_year THEN 'same name and batch' END, CASE WHEN x.email_lookup_hash=y.email_lookup_hash THEN 'same email' END, CASE WHEN x.phone_lookup_hash=y.phone_lookup_hash THEN 'same phone' END, CASE WHEN x.reg_hash=y.reg_hash THEN 'same registration number' END],NULL) AS reasons FROM alumni a JOIN alumni b ON a.id<b.id LEFT JOIN alumni_contacts x ON x.alumni_id=a.id LEFT JOIN alumni_contacts y ON y.alumni_id=b.id WHERE a.status<>'archived' AND b.status<>'archived') t WHERE cardinality(reasons)>0 ORDER BY recent DESC LIMIT 100`);
  res.json({ data: rows, canMerge: req.can('alumni.merge') });
}));
// Merge: the kept record gains anything it lacks; nothing from the other record is thrown away.
recordsRouter.post('/merge', wrap(async (req, res) => {
  if (!req.can('alumni.merge')) return denied(res);
  const p = z.object({ keepId: z.string().uuid(), mergeId: z.string().uuid() }).refine((x) => x.keepId !== x.mergeId).safeParse(req.body);
  if (!p.success) return res.status(422).json({ message: 'Choose two different records.' });
  const { keepId, mergeId } = p.data, db = await pool.connect();
  try {
    await db.query('BEGIN');
    const both = (await db.query(`SELECT id,slug,full_name,status FROM alumni WHERE id=ANY($1) ORDER BY id FOR UPDATE`, [[keepId, mergeId]])).rows;
    if (both.length !== 2 || both.some((r) => r.status === 'archived')) { await db.query('ROLLBACK'); return res.status(409).json({ message: 'Both records must exist and not be archived.' }); }
    const gone = both.find((r) => r.id === mergeId);
    await db.query(`UPDATE alumni k SET juit_degree_level=CASE WHEN k.juit_degree_level='Needs Review' THEN m.juit_degree_level ELSE k.juit_degree_level END,city=coalesce(nullif(k.city,''),m.city),country=coalesce(nullif(k.country,''),m.country),designation=coalesce(nullif(k.designation,''),m.designation),company=coalesce(nullif(k.company,''),m.company),higher_education=coalesce(nullif(k.higher_education,''),m.higher_education),linkedin_url=coalesce(nullif(k.linkedin_url,''),m.linkedin_url),biography=coalesce(nullif(k.biography,''),m.biography),profile_image_url=coalesce(k.profile_image_url,m.profile_image_url),department_id=coalesce(k.department_id,m.department_id),updated_at=now() FROM alumni m WHERE k.id=$1 AND m.id=$2`, [keepId, mergeId]);
    await db.query(`UPDATE alumni SET profile_image_url=NULL WHERE id=$2 AND profile_image_url IS NOT DISTINCT FROM (SELECT profile_image_url FROM alumni WHERE id=$1)`, [keepId, mergeId]);
    // Contacts: one email and one phone per record, so a differing second value is kept in the private student record.
    const c = async (id) => (await db.query('SELECT * FROM alumni_contacts WHERE alumni_id=$1', [id])).rows[0];
    const k = await c(keepId), m = await c(mergeId);
    if (m) {
      const list = (row) => { if (!row?.student_record) return []; const r = JSON.parse(decrypt(row.student_record)); return Array.isArray(r) ? r : Object.entries(r); };
      const record = [...list(k)]; for (const e of list(m)) if (!record.some((x) => x[0] === e[0] && x[1] === e[1])) record.push(e);
      const set = { email_ciphertext: k?.email_ciphertext, email_lookup_hash: k?.email_lookup_hash, phone_ciphertext: k?.phone_ciphertext, phone_lookup_hash: k?.phone_lookup_hash, reg_hash: k?.reg_hash };
      for (const [f, label] of [['email', 'Other email (merged record)'], ['phone', 'Other phone (merged record)']]) {
        if (!m[`${f}_ciphertext`]) continue;
        if (!set[`${f}_ciphertext`]) { set[`${f}_ciphertext`] = m[`${f}_ciphertext`]; set[`${f}_lookup_hash`] = m[`${f}_lookup_hash`]; }
        else if (m[`${f}_lookup_hash`] !== set[`${f}_lookup_hash`]) record.push([label, decrypt(m[`${f}_ciphertext`])]);
      }
      set.reg_hash ??= m.reg_hash;
      await db.query('DELETE FROM alumni_contacts WHERE alumni_id=$1', [mergeId]);
      await db.query(`INSERT INTO alumni_contacts(alumni_id,email_ciphertext,email_lookup_hash,phone_ciphertext,phone_lookup_hash,student_record,reg_hash) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (alumni_id) DO UPDATE SET email_ciphertext=$2,email_lookup_hash=$3,phone_ciphertext=$4,phone_lookup_hash=$5,student_record=$6,reg_hash=$7,updated_at=now()`, [keepId, set.email_ciphertext, set.email_lookup_hash, set.phone_ciphertext, set.phone_lookup_hash, record.length ? encrypt(JSON.stringify(record)) : null, set.reg_hash]);
    }
    await db.query(`DELETE FROM alumni_details d WHERE d.alumni_id=$2 AND EXISTS(SELECT 1 FROM alumni_details x WHERE x.alumni_id=$1 AND x.kind=d.kind AND lower(x.title)=lower(d.title) AND coalesce(x.organisation,'')=coalesce(d.organisation,''))`, [keepId, mergeId]);
    await db.query('UPDATE alumni_details SET alumni_id=$1 WHERE alumni_id=$2', [keepId, mergeId]);
    await db.query('UPDATE alumni_consents SET alumni_id=$1 WHERE alumni_id=$2', [keepId, mergeId]);
    await db.query('UPDATE alumni_submissions SET target_alumni_id=$1 WHERE target_alumni_id=$2', [keepId, mergeId]);
    await db.query('INSERT INTO alumni_slug_history(slug,alumni_id) VALUES($1,$2) ON CONFLICT (slug) DO UPDATE SET alumni_id=$2', [gone.slug, keepId]);
    await db.query(`UPDATE alumni SET status='archived',public_profile_consent=FALSE,merged_into=$1,updated_at=now() WHERE id=$2`, [keepId, mergeId]);
    await withAudit(req, 'alumni.merge', keepId, { merged_id: mergeId, merged_name: gone.full_name });
    await db.query('COMMIT'); res.json({ ok: true });
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}));
// A value saved under a different key is reported, not thrown, so one bad row cannot break the list.
const open = (b) => { if (!b) return ''; try { return decrypt(b).toLowerCase(); } catch { return '(cannot decrypt)'; } };
recordsRouter.get('/', wrap(async (req, res) => {
  if (!req.can('alumni.read')) return denied(res);
  const v = [], w = [], t = (k) => String(req.query[k] || '').trim().slice(0, 100), q = t('q');
  if (q) {
    v.push(`%${q}%`); let c = `(full_name ILIKE $1 OR company ILIKE $1 OR designation ILIKE $1 OR city ILIKE $1 OR country ILIKE $1`;
    // Searching by email is only possible for admins who may see emails.
    // Contacts are encrypted, so partial matches are found after decrypting, only for permitted admins.
    const byEmail = req.can('contacts.email.read'), digits = /^[+\d\s().-]+$/.test(q) ? q.replace(/\D/g, '') : '';
    const byPhone = req.can('contacts.phone.read') && digits.length >= 5;
    if ((byEmail && /[@.a-z]/i.test(q) && q.length >= 3) || byPhone) {
      const all = (await pool.query('SELECT alumni_id,email_ciphertext,phone_ciphertext FROM alumni_contacts')).rows;
      v.push(all.filter((x) => (byEmail && open(x.email_ciphertext).includes(q.toLowerCase())) || (byPhone && open(x.phone_ciphertext).replace(/\D/g, '').includes(digits))).map((x) => x.alumni_id));
      c += ` OR id=ANY($${v.length}::uuid[])`;
    }
    w.push(c + ')');
  }
  for (const [key, expr] of [['batch', 'graduation_year::text'], ['designation', "coalesce(designation,'')"], ['company', "coalesce(company,'')"]]) if (t(key)) { v.push(`%${t(key)}%`); w.push(`${expr} ILIKE $${v.length}`); }
  if (t('place')) { v.push(`%${t('place')}%`); w.push(`(coalesce(city,'') ILIKE $${v.length} OR coalesce(country,'') ILIKE $${v.length})`); }
  if (/^[0-9a-f-]{36}$/i.test(t('department'))) { v.push(t('department')); w.push(`department_id=$${v.length}`); }
  const status = ['draft', 'published', 'archived', 'all'].includes(t('status')) ? t('status') : 'active';
  if (status === 'active') w.push("status<>'archived'"); else if (status !== 'all') { v.push(status); w.push(`status=$${v.length}`); }
  const where = w.length ? `WHERE ${w.join(' AND ')}` : '', page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = (await pool.query(`SELECT count(*)::int AS n FROM alumni ${where}`, v)).rows[0].n;
  const { rows } = await pool.query(`SELECT ${cols} FROM alumni ${where} ORDER BY full_name,id LIMIT 50 OFFSET ${50 * (page - 1)}`, v);
  const email = req.can('contacts.email.read'), phone = req.can('contacts.phone.read');
  if ((email || phone) && rows.length) {
    const found = new Map((await pool.query('SELECT alumni_id,email_ciphertext,phone_ciphertext FROM alumni_contacts WHERE alumni_id=ANY($1::uuid[])', [rows.map((r) => r.id)])).rows.map((x) => [x.alumni_id, x]));
    for (const r of rows) { if (email) r.email = open(found.get(r.id)?.email_ciphertext); if (phone) r.phone = open(found.get(r.id)?.phone_ciphertext); }
    await pool.query("INSERT INTO audit_logs(actor_admin_id,action,entity_type,ip_address,metadata) VALUES($1,'contact.list','alumni',$2,$3)", [req.adminId, req.ip, { count: rows.length }]);
  }
  res.set('Cache-Control', 'no-store').json({ data: rows, total, page, pages: Math.max(1, Math.ceil(total / 50)), canEdit: req.can('alumni.update'), canArchive: req.can('alumni.archive'), canCreate: req.can('alumni.create'), canDelete: req.can('alumni.delete'), canMerge: req.can('alumni.merge') });
}));
recordsRouter.post('/:id/archive', wrap(async (req, res) => {
  if (!req.can('alumni.archive')) return denied(res);
  const ok = await pool.query(`UPDATE alumni SET status='archived',updated_at=now() WHERE id=$1 AND status<>'archived'`, [req.params.id]);
  if (!ok.rowCount) return res.status(409).json({ message: 'Already archived.' });
  await withAudit(req, 'alumni.archive', req.params.id, { reason: String(req.body?.reason || '').slice(0, 300) }); res.json({ ok: true });
}));
// Restored records come back as drafts: publishing is always a separate, consent-checked step.
recordsRouter.post('/:id/restore', wrap(async (req, res) => {
  if (!req.can('alumni.archive')) return denied(res);
  const ok = await pool.query(`UPDATE alumni SET status='draft',merged_into=NULL,updated_at=now() WHERE id=$1 AND status='archived'`, [req.params.id]);
  if (!ok.rowCount) return res.status(409).json({ message: 'This record is not archived.' });
  await withAudit(req, 'alumni.restore', req.params.id, {}); res.json({ ok: true });
}));
// Permanent deletion: archived records only, name typed to confirm, and the audit entry keeps no private data.
recordsRouter.post('/:id/delete', wrap(async (req, res) => {
  if (!req.can('alumni.delete')) return denied(res);
  const a = (await pool.query('SELECT full_name,graduation_year,status,profile_image_url FROM alumni WHERE id=$1', [req.params.id])).rows[0];
  if (!a) return res.status(404).json({ message: 'Not found.' });
  if (a.status !== 'archived') return res.status(409).json({ message: 'Archive the record first.' });
  if (req.body?.confirm !== a.full_name) return res.status(422).json({ message: 'Type the full name exactly to confirm.' });
  try { await pool.query('DELETE FROM alumni WHERE id=$1', [req.params.id]); } catch (e) { if (e.code === '23503') return res.status(409).json({ message: 'Other records still refer to this one. Keep it archived.' }); throw e; }
  const photo = /photos\/([0-9a-f-]{36})$/i.exec(a.profile_image_url || '')?.[1];
  if (photo) await pool.query('DELETE FROM photos WHERE id=$1', [photo]);
  await withAudit(req, 'alumni.delete', req.params.id, { name: a.full_name, batch: a.graduation_year }); res.json({ ok: true });
}));
recordsRouter.post('/:id', wrap(async (req, res) => {
  const p = schema.safeParse(req.body), { id } = req.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ message: 'Not found.' });
  if (!p.success) return res.status(422).json({ message: 'Check the name, year and LinkedIn link (it must start with https://).' });
  const d = p.data;
  const old = (await pool.query('SELECT status FROM alumni WHERE id=$1', [id])).rows[0];
  if (!old) return res.status(404).json({ message: 'Not found.' });
  if (!req.can('alumni.update') || ((d.status === 'archived') !== (old.status === 'archived') && !req.can('alumni.archive'))) return denied(res);
  if (d.status === 'published' && !d.consent) return res.status(422).json({ message: 'Publishing needs the person’s consent.' });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.actor',$1,true), set_config('app.consent_source','admin record edit',true)", [req.adminId]);
    await db.query('UPDATE alumni SET full_name=$2,graduation_year=$3,city=$4,country=$5,designation=$6,company=$7,higher_education=$8,linkedin_url=$9,status=$10,public_profile_consent=$11,department_id=$12,biography=$13,industry=$14,juit_degree_level=coalesce($15,juit_degree_level),updated_at=now() WHERE id=$1',
    [id, d.full_name, d.graduation_year, d.city, d.country, d.designation, d.company, d.higher_education, d.linkedin_url || null, d.status, d.consent, d.department_id || null, d.biography, d.industry, d.juit_degree_level ?? null]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  await pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,'alumni.update','alumni',$2,$3)`, [req.adminId, id, req.ip]);
  res.json({ ok: true });
}));
