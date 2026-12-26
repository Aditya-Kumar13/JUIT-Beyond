import { DEGREES } from '../../lib/degree.js';
import { cols } from '../admin/records.routes.js';
import { resolve } from '../../db/geo.js';
import { Router } from 'express';
import { pool } from '../../db/pool.js';
import { decrypt, encrypt, lookup } from '../../db/crypto.js';
const wrap = (fn) => (req, res, next) => fn(req, res).catch((e) => e.code === '23505' ? res.status(409).json({ message: 'That already exists.' }) : next(e));
const rows = async (sql, v) => (await pool.query(sql, v)).rows;
const live = `status='published' AND public_profile_consent`;
export const publicExtras = Router();
publicExtras.get('/departments', wrap(async (_req, res) => res.json({ data: await rows('SELECT id,name FROM departments WHERE is_active ORDER BY name') })));
publicExtras.get('/stats', wrap(async (_req, res) => res.json((await rows(`SELECT count(*)::int AS alumni, count(DISTINCT graduation_year)::int AS batches, count(DISTINCT nullif(lower(trim(company)),''))::int AS companies, count(DISTINCT nullif(lower(trim(country)),''))::int AS countries FROM alumni WHERE ${live}`))[0])));

publicExtras.get('/batches', wrap(async (_req, res) => res.json({ data: await rows(`SELECT graduation_year AS year, count(*)::int AS count FROM alumni WHERE ${live} GROUP BY 1 ORDER BY 1 DESC`) })));

export const adminExtras = Router();
const need = (code) => (req, res, next) => req.can(code) ? next() : res.status(403).json({ message: 'You do not have permission for this.' });
const uuid = (req, res, next) => /^[0-9a-f-]{36}$/i.test(req.params.id) ? next() : res.status(404).json({ message: 'Not found.' });
const log = (req, action, id) => pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,$2,'alumni',$3,$4)`, [req.adminId, action, id, req.ip]);
adminExtras.post('/departments', need('alumni.update'), wrap(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 2 || name.length > 100) return res.status(422).json({ message: 'Use 2 to 100 characters.' });
  await pool.query('INSERT INTO departments(name) VALUES($1)', [name]); res.json({ ok: true });
}));
adminExtras.get('/analytics', need('alumni.read'), wrap(async (req, res) => {
  const [from, to] = [req.query.from, req.query.to].map((v) => v || null);
  if ([from, to].some((v) => v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) || (from && to && from > to)) return res.status(422).json({ message: 'Choose a valid date range.' });
  const dep = req.query.departmentId || null;
  if (dep && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(dep)) return res.status(422).json({ message: 'Choose a valid department.' });
  const degree = req.query.degree || null;
  if (degree && !DEGREES.includes(degree)) return res.status(422).json({ message: 'Choose a valid degree level.' });
  // All values are validated above, so they are safe to place in the query.
  const range = `TRUE${from ? ` AND a.created_at>='${from}'::date` : ''}${to ? ` AND a.created_at<'${to}'::date+1` : ''}${dep ? ` AND a.department_id='${dep}'` : ''}${degree ? ` AND a.juit_degree_level='${degree}'` : ''}`;
  const group = (col, src = 'alumni a', limit = 15) => rows(`SELECT ${col} AS label, count(*)::int AS count FROM ${src} WHERE ${range} GROUP BY 1 ORDER BY 2 DESC LIMIT ${limit}`);
  const [totals] = await rows(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status='published')::int AS published, count(*) FILTER (WHERE status='archived')::int AS archived, count(DISTINCT graduation_year)::int AS batches, count(DISTINCT department_id)::int AS departments, count(c.email_ciphertext)::int AS email, count(c.phone_ciphertext)::int AS phone FROM alumni a LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE ${range}`);
  const completeness = await rows(`SELECT CASE WHEN x.complete<34 THEN '0 to 33%' WHEN x.complete<67 THEN '34 to 66%' ELSE '67 to 100%' END AS label, count(*)::int AS count FROM (SELECT ${cols} FROM alumni WHERE id IN (SELECT a.id FROM alumni a WHERE ${range})) x GROUP BY 1 ORDER BY 1`);
  const states = {};
  for (const r of await rows(`SELECT city,country,count(*)::int AS n FROM alumni a WHERE ${range} AND coalesce(trim(city),'')<>'' GROUP BY 1,2`)) {
    const place = resolve(r.city, r.country), name = place.state?.name ?? place.state;
    if (place.country?.code === 'IN' && name) states[name] = (states[name] || 0) + r.n;
  }
  res.json({ totals, completeness, batches: await group('a.graduation_year', 'alumni a', 100), 'By degree': await group('a.juit_degree_level'), states: Object.entries(states).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count), 'By status': await group('a.status'), 'By batch': await group('a.graduation_year'), 'By department': await group(`coalesce(d.name,'Not set')`, 'alumni a LEFT JOIN departments d ON d.id=a.department_id'), 'By country': await group(`coalesce(nullif(trim(a.country),''),'Not set')`), 'By company': await group(`coalesce(nullif(trim(a.company),''),'Not set')`), 'By industry': await group(`coalesce(nullif(trim(a.industry),''),'Not set')`), 'By city': await group(`coalesce(nullif(trim(a.city),''),'Not set')`), 'By designation': await group(`coalesce(nullif(trim(a.designation),''),'Not set')`), 'Submissions by month': await rows(`SELECT to_char(created_at,'YYYY-MM') AS label, count(*)::int AS count FROM alumni_submissions GROUP BY 1 ORDER BY 1 DESC LIMIT 12`), 'Profiles missing details': await rows(`SELECT v.label, count(*)::int AS count FROM alumni a, LATERAL (VALUES ('No photo',a.profile_image_url),('No city',a.city),('No company',a.company),('No biography',a.biography)) v(label,x) WHERE coalesce(v.x,'')='' AND a.status<>'archived' GROUP BY 1`) });
}));
// Each field has its own read permission; updating does not require being able to read.
adminExtras.get('/contact/:id', uuid, wrap(async (req, res) => {
  const email = req.can('contacts.email.read'), phone = req.can('contacts.phone.read'), record = req.can('alumni.contact.read'), canEdit = req.can('alumni.contact.update');
  if (!email && !phone && !record && !canEdit) return res.status(403).json({ message: 'You do not have permission for this.' });
  const c = (await rows('SELECT email_ciphertext,phone_ciphertext,student_record FROM alumni_contacts WHERE alumni_id=$1', [req.params.id]))[0];
  if (email || phone || record) await log(req, 'contact.read', req.params.id);
  res.json({ canEdit, email: email && c?.email_ciphertext ? decrypt(c.email_ciphertext) : '', phone: phone && c?.phone_ciphertext ? decrypt(c.phone_ciphertext) : '', record: record && c?.student_record ? JSON.parse(decrypt(c.student_record)) : {} });
}));
adminExtras.post('/contact/:id', uuid, need('alumni.contact.update'), wrap(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(), phone = String(req.body?.phone || '').trim();
  if ((email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || (phone && !/^\+?[\d ()-]{7,20}$/.test(phone))) return res.status(422).json({ message: 'Check the email and phone number.' });
  await pool.query('INSERT INTO alumni_contacts(alumni_id) VALUES($1) ON CONFLICT DO NOTHING', [req.params.id]);
  // A blank clears the value only for someone who could see it; otherwise it means "leave as is".
  for (const [field, value] of [['email', email], ['phone', phone]]) if (value || req.can(`contacts.${field}.read`)) await pool.query(`UPDATE alumni_contacts SET ${field}_ciphertext=$2,${field}_lookup_hash=$3,updated_at=now() WHERE alumni_id=$1`, [req.params.id, value ? encrypt(value) : null, value ? lookup(value) : null]);
  await log(req, 'contact.update', req.params.id); res.json({ ok: true });
}));
