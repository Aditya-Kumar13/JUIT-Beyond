import { getSettings } from '../../db/settings.js';
import { sendRejection } from '../../db/mail.js';
import { Router } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { pool } from '../../db/pool.js';
import { env } from '../../config/env.js';
import { adminExtras } from '../public/extras.routes.js';
import { transferRouter } from './transfer.routes.js';
import { recordsRouter } from './records.routes.js';
import { checkPassword, hashPassword, decrypt, slugify } from '../../db/crypto.js';
import { superRouter } from './super.routes.js';
import { adminPosts } from '../public/posts.routes.js';
import { adminFeatures } from '../public/features.routes.js';
import { writeSheet, sheetPath } from '../../db/registrations-sheet.js';
export const adminRouter = Router();
const sign = (v) => createHmac('sha256', env.SESSION_SECRET).update(v).digest('hex');
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const log = (db, req, action, type, id, meta = {}) => db.query('INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address,metadata) VALUES($1,$2,$3,$4,$5,$6)', [req.adminId, action, type, id, req.ip, meta]);
const need = (code) => (req, res, next) => req.can(code) ? next() : res.status(403).json({ message: 'You do not have permission for this.' });
// The password hash is part of the signature, so changing a password ends old sessions.
async function startSession(res, id, hash) {
  const age = (await getSettings()).session_hours * 3600000;
  const body = `${id}.${Date.now() + age}`;
  res.cookie('session', `${body}.${sign(`${body}.${hash}`)}`, { ...cookie, maxAge: age }).json({ ok: true });
}
const cookie = { httpOnly: true, sameSite: 'strict', secure: env.COOKIE_SECURE === 'true', path: '/' };

adminRouter.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), wrap(async (req, res) => {
  const { email, password } = req.body ?? {};
  const u = (await pool.query('SELECT * FROM admin_users WHERE email=$1 AND is_active', [String(email).toLowerCase()])).rows[0];
  if (!u || !checkPassword(String(password), u.password_hash)) {
    await pool.query(`INSERT INTO audit_logs(action,entity_type,entity_id,ip_address) VALUES('login.failed','admin_user',$1,$2)`, [u?.id ?? null, req.ip]);
    return res.status(401).json({ message: 'Wrong email or password.' });
  }
  req.adminId = u.id; await log(pool, req, 'login', 'admin_user', u.id);
  await startSession(res, u.id, u.password_hash);
}));
adminRouter.use(wrap(async (req, res, next) => {
  const [id, exp, mac] = (/(?:^|; )session=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '').split('.');
  const user = /^[0-9a-f-]{36}$/.test(id) && (await pool.query('SELECT password_hash FROM admin_users WHERE id=$1 AND is_active', [id])).rows[0];
  const good = user && mac?.length === 64 && Number(exp) > Date.now() && timingSafeEqual(Buffer.from(mac), Buffer.from(sign(`${id}.${exp}.${user.password_hash}`)));
  if (!good || (await pool.query('SELECT 1 FROM revoked_sessions WHERE token_hash=$1', [sign(mac)])).rowCount) return res.status(401).json({ message: 'Please sign in.' });
  req.session = { hash: sign(mac), expires: new Date(Number(exp)) };
  req.adminId = id;
  const { rows } = await pool.query('SELECT r.name,p.code FROM admin_roles ar JOIN roles r ON r.id=ar.role_id LEFT JOIN role_permissions rp ON rp.role_id=r.id LEFT JOIN permissions p ON p.id=rp.permission_id WHERE ar.admin_id=$1', [id]);
  req.isSuper = rows.some((r) => r.name === 'super_admin');
  req.codes = req.isSuper ? (await pool.query('SELECT code FROM permissions')).rows.map((r) => r.code) : rows.map((r) => r.code).filter(Boolean);
  req.can = (code) => req.codes.includes(code);
  next();
}));
adminRouter.post('/logout', wrap(async (req, res) => {
  await pool.query('DELETE FROM revoked_sessions WHERE expires_at<now()');
  await pool.query('INSERT INTO revoked_sessions VALUES($1,$2) ON CONFLICT DO NOTHING', [req.session.hash, req.session.expires]);
  await log(pool, req, 'logout', 'admin_user', req.adminId);
  res.clearCookie('session', cookie).json({ ok: true });
}));
adminRouter.param('id', (req, res, next, id) => /^[0-9a-f-]{36}$/i.test(id) ? next() : res.status(404).json({ message: 'Not found.' }));
adminRouter.use('/super', (req, res, next) => req.isSuper ? next() : res.status(403).json({ message: 'Super Admin only.' }), superRouter);
adminRouter.use('/posts', adminPosts);
adminRouter.use('/', adminExtras);
adminRouter.use('/', adminFeatures);
adminRouter.use('/transfer', transferRouter);
adminRouter.use('/records', recordsRouter);
adminRouter.post('/password', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), wrap(async (req, res) => {
  const { current, next } = req.body ?? {};
  if (typeof next !== 'string' || next.length < 12 || next.length > 200) return res.status(422).json({ message: 'Use 12 to 200 characters.' });
  const u = (await pool.query('SELECT password_hash FROM admin_users WHERE id=$1', [req.adminId])).rows[0];
  if (!checkPassword(String(current), u.password_hash)) return res.status(422).json({ message: 'Current password is wrong.' });
  const hash = hashPassword(next);
  await pool.query('UPDATE admin_users SET password_hash=$2 WHERE id=$1', [req.adminId, hash]);
  await log(pool, req, 'password.change', 'admin_user', req.adminId);
  await startSession(res, req.adminId, hash);
}));
adminRouter.get('/registrations.xlsx', need('contacts.email.read'), wrap(async (_req, res) => { await writeSheet(); res.download(sheetPath, 'registrations.xlsx'); }));
adminRouter.get('/me', (req, res) => res.json({ ok: true, isSuper: req.isSuper, can: req.codes }));
adminRouter.get('/overview', wrap(async (req, res) => {
  const off = (v) => 50 * (Math.min(1e6, Math.max(1, parseInt(v, 10) || 1)) - 1);
  const s = await pool.query(`SELECT id,full_name,graduation_year,designation,company,city,country,biography,linkedin_url,higher_education,submission_type,email_verified_at,extras,(SELECT name FROM departments d WHERE d.id=department_id) AS department,(SELECT json_build_object('full_name',a.full_name,'graduation_year',a.graduation_year,'designation',a.designation,'company',a.company,'city',a.city,'country',a.country,'biography',a.biography,'linkedin_url',a.linkedin_url,'higher_education',a.higher_education,'department',(SELECT name FROM departments x WHERE x.id=a.department_id)) FROM alumni a WHERE a.id=target_alumni_id) AS current FROM alumni_submissions WHERE status='pending' ORDER BY created_at,id LIMIT 50 OFFSET $1`, [off(req.query.sp)]);
  const d = await pool.query(`SELECT id,full_name,graduation_year,company FROM alumni WHERE status='draft' ORDER BY created_at,id LIMIT 50 OFFSET $1`, [off(req.query.dp)]);
  const waiting = req.isSuper ? (await pool.query(`SELECT count(*)::int AS n FROM alumni WHERE ${notWithdrawn}`)).rows[0].n : 0;
  res.json({ waiting, submissions: req.can('submissions.read') ? s.rows : [], drafts: req.can('alumni.read') ? d.rows : [], isSuper: req.isSuper, can: req.codes });
}));
adminRouter.get('/stats', wrap(async (req, res) => {
  const [from, to] = [req.query.from, req.query.to].map((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const range = 'created_at>=coalesce($1::date,\'-infinity\') AND created_at<coalesce($2::date+1,\'infinity\')';
  const out = {};
  const add = async (code, table, label, where) => { if (req.can(code)) out[label] = (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where} AND ${range}`, [from, to])).rows[0].n; };
  await add('submissions.read', 'alumni_submissions', 'Submissions received', 'TRUE');
  for (const st of ['pending', 'approved', 'rejected']) await add('submissions.read', 'alumni_submissions', `Submissions ${st}`, `status='${st}'`);
  await add('alumni.read', 'alumni', 'Alumni added', 'TRUE');
  await add('alumni.read', 'alumni', 'Alumni published', "status='published'");
  res.json(out);
}));
adminRouter.post('/submissions/:id/:decision', need('submissions.review'), wrap(async (req, res) => {
  const approve = req.params.decision === 'approve';
  if (!approve && req.params.decision !== 'reject') return res.status(404).json({ message: 'Not found.' });
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500);
  if (!approve && reason.length < 3) return res.status(422).json({ message: 'Give a reason for rejecting.' });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const s = (await db.query(`SELECT * FROM alumni_submissions WHERE id=$1 AND status='pending' FOR UPDATE`, [req.params.id])).rows[0];
    const update = s?.submission_type === 'profile_update';
    const dup = s && approve && !update && (await db.query('SELECT 1 FROM alumni_contacts WHERE email_lookup_hash=$1', [s.email_lookup_hash])).rowCount;
    const unverified = s && approve && !s.email_verified_at;
    if (unverified) { await db.query('ROLLBACK'); return res.status(409).json({ message: 'The applicant has not verified this email yet.' }); }
    if (!s || dup) { await db.query('ROLLBACK'); return res.status(409).json({ message: dup ? 'An alumni record already uses this email.' : 'Already reviewed.' }); }
    if (approve && !update && !req.isSuper) { await db.query('ROLLBACK'); return res.status(403).json({ message: 'Only a Super Admin can publish a new registration.' }); }
    if (approve && !update) await db.query("SELECT set_config('app.consent_source',$1,true), set_config('app.consent_version','registration-v1',true), set_config('app.consent_wording','Publish my profile (not my email) once approved',true), set_config('app.actor',$2,true)", [`registration ${s.id}, email verified ${s.email_verified_at.toISOString()}`, req.adminId]);
    if (approve && !update && !s.public_profile_consent) await db.query("SELECT set_config('app.consent_source','Super Admin publish approval',true), set_config('app.consent_wording','',true)");
    if (approve && update) {
      await db.query(`INSERT INTO alumni_consents(alumni_id,granted,source,consent_version,wording,recorded_by) VALUES($1,TRUE,$2,'update-v1','These are my details, and I consent to them being shown on my profile once approved',$3)`, [s.target_alumni_id, `profile update ${s.id}, email verified ${s.email_verified_at.toISOString()}`, req.adminId]);
      await db.query(`UPDATE alumni SET full_name=$2,graduation_year=$3,city=coalesce(nullif($4,''),city),country=coalesce(nullif($5,''),country),designation=coalesce(nullif($6,''),designation),company=coalesce(nullif($7,''),company),department_id=coalesce($8,department_id),biography=coalesce(nullif($9,''),biography),linkedin_url=coalesce(nullif($10,''),linkedin_url),higher_education=coalesce(nullif($11,''),higher_education),updated_at=now() WHERE id=$1`, [s.target_alumni_id, s.full_name, s.graduation_year, s.city, s.country, s.designation, s.company, s.department_id, s.biography, s.linkedin_url, s.higher_education]);
      const { timeline = [], privacy } = s.extras;
      if (privacy) await db.query('UPDATE alumni SET privacy=$2 WHERE id=$1', [s.target_alumni_id, privacy]);
      for (const t of timeline) await db.query('INSERT INTO alumni_details(alumni_id,kind,title,organisation,start_year,end_year) VALUES($1,$2,$3,$4,$5,$6)', [s.target_alumni_id, t.kind, t.title, t.organisation, t.start_year, t.end_year]);
    } else if (approve) {
      const a = await db.query(`INSERT INTO alumni(slug,full_name,graduation_year,city,country,designation,company,department_id,public_profile_consent,status,linkedin_url,higher_education,biography) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,nullif($11,''),nullif($12,''),nullif($13,'')) RETURNING id`, [slugify(s.full_name), s.full_name, s.graduation_year, s.city, s.country, s.designation, s.company, s.department_id, true, 'published', s.linkedin_url, s.higher_education, s.biography]);
      await db.query('INSERT INTO alumni_contacts(alumni_id,email_ciphertext,email_lookup_hash) VALUES($1,$2,$3)', [a.rows[0].id, s.email_ciphertext, s.email_lookup_hash]);
    }
    await db.query('UPDATE alumni_submissions SET status=$2,reviewed_by=$3,reviewed_at=now(),review_reason=$4 WHERE id=$1', [s.id, approve ? 'approved' : 'rejected', req.adminId, approve ? null : reason]);
    await log(db, req, req.params.decision, 'submission', s.id, approve ? {} : { reason }); await db.query('COMMIT'); res.json({ ok: true });
    // Only verified addresses are mailed, so the form cannot be used to email strangers.
    if (!approve && s.email_verified_at) getSettings().then((c) => c.notify_rejections && sendRejection(decrypt(s.email_ciphertext), reason, c.support_email)).catch((e) => console.error('Email failed:', e.message));
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}));
// Super Admin approval publishes drafts. People who withdrew consent stay hidden.
const notWithdrawn = `status='draft' AND (public_profile_consent OR (SELECT granted FROM alumni_consents c WHERE c.alumni_id=alumni.id ORDER BY c.id DESC LIMIT 1) IS DISTINCT FROM FALSE)`;
async function publish(req, id) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.consent_source','Super Admin publish approval',true), set_config('app.actor',$1,true)", [req.adminId]);
    const done = await db.query(`UPDATE alumni SET status='published',public_profile_consent=TRUE,updated_at=now() WHERE ${notWithdrawn} AND ($1::uuid IS NULL OR id=$1)`, [id]);
    if (done.rowCount) await log(db, req, id ? 'publish' : 'publish.all', 'alumni', id, { count: done.rowCount });
    await db.query('COMMIT'); return done.rowCount;
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}
const superOnly = (req, res, next) => req.isSuper ? next() : res.status(403).json({ message: 'Only a Super Admin can publish.' });
adminRouter.post('/alumni/publish-all', superOnly, wrap(async (req, res) => res.json({ ok: true, count: await publish(req, null) })));
adminRouter.post('/alumni/:id/publish', superOnly, wrap(async (req, res) => {
  if (!await publish(req, req.params.id)) return res.status(409).json({ message: 'Not published: it is not a draft, or this person asked for their profile to be removed.' });
  res.json({ ok: true });
}));
// One field of one record. Each field has its own permission, checked here and not in the browser.
adminRouter.get('/alumni/:id/contact', wrap(async (req, res) => {
  const field = req.query.field === 'phone' ? 'phone' : 'email';
  if (!req.can(`contacts.${field}.read`)) return res.status(403).json({ message: 'You do not have permission for this.' });
  const a = (await pool.query(`SELECT c.${field}_ciphertext AS value FROM alumni a LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE a.id=$1`, [req.params.id])).rows[0];
  if (!a) return res.status(404).json({ message: 'This record no longer exists.' });
  await log(pool, req, 'contact.read', 'alumni', req.params.id, { field });
  res.set('Cache-Control', 'no-store').json({ [field]: a.value ? decrypt(a.value) : null });
}));
