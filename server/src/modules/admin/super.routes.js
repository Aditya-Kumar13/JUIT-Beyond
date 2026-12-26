import { getSettings } from '../../db/settings.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { hashPassword } from '../../db/crypto.js';
export const superRouter = Router();
const wrap = (fn) => (req, res, next) => fn(req, res).catch((e) => e.code === '23505' ? res.status(409).json({ message: 'That name or email already exists.' }) : e.name === 'ZodError' || e.code === '22P02' || e.code === '23503' ? res.status(422).json({ message: 'Check the details. Passwords need 12 or more characters.' }) : next(e));
const log = (req, action, type, id, meta = {}) => pool.query('INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,metadata,ip_address) VALUES($1,$2,$3,$4,$5,$6)', [req.adminId, action, type, id, meta, req.ip]);
const setRole = (userId, roleId) => pool.query('WITH gone AS (DELETE FROM admin_roles WHERE admin_id=$1 AND role_id<>$2) INSERT INTO admin_roles VALUES($1,$2) ON CONFLICT DO NOTHING', [userId, roleId]);

superRouter.param('id', (req, res, next, id) => { if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ message: 'Not found.' }); req.params.id = id.toLowerCase(); next(); });
superRouter.get('/audit', wrap(async (req, res) => {
  const day = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default('');
  const d = z.object({ q: z.string().max(100).default(''), actor: z.string().max(200).default(''), from: day, to: day, page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
  const { rows } = await pool.query(`SELECT l.id,l.action,l.entity_type,l.entity_id,l.metadata,l.created_at,u.email FROM audit_logs l LEFT JOIN admin_users u ON u.id=l.actor_admin_id
    WHERE ($1='' OR strpos(lower(concat_ws(' ',l.action,l.entity_type,l.entity_id::text,l.metadata::text)),lower($1))>0) AND ($2='' OR u.email=lower($2))
    AND ($3='' OR l.created_at>=nullif($3,'')::date) AND ($4='' OR l.created_at<nullif($4,'')::date+1)
    ORDER BY l.created_at DESC,l.id LIMIT 50 OFFSET $5`, [d.q, d.actor, d.from, d.to, 50 * (d.page - 1)]);
  res.json({ data: rows });
}));
superRouter.post('/roles/:id/rename', wrap(async (req, res) => {
  const name = z.string().trim().min(2).max(40).parse(req.body?.name);
  const done = await pool.query(`UPDATE roles SET name=$2 WHERE id=$1 AND name NOT IN ('admin','super_admin') AND $2<>'super_admin'`, [req.params.id, name]);
  if (!done.rowCount) return res.status(409).json({ message: 'This role cannot be renamed.' });
  await log(req, 'role.rename', 'role', req.params.id, { name }); res.json({ ok: true });
}));
superRouter.get('/team', wrap(async (req, res) => {
  const q = async (sql) => (await pool.query(sql)).rows;
  const offset = 50 * (Math.max(1, parseInt(req.query.logs, 10) || 1) - 1);
  res.json({
    users: await q('SELECT u.id,u.email,u.is_active,ar.role_id FROM admin_users u LEFT JOIN admin_roles ar ON ar.admin_id=u.id ORDER BY u.email,ar.role_id LIMIT 50 OFFSET ' + 50 * (Math.max(1, parseInt(req.query.page, 10) || 1) - 1)),
    roles: await q(`SELECT r.id,r.name,coalesce(array_agg(p.code) FILTER (WHERE p.code IS NOT NULL),'{}') AS codes FROM roles r LEFT JOIN role_permissions rp ON rp.role_id=r.id LEFT JOIN permissions p ON p.id=rp.permission_id GROUP BY r.id ORDER BY r.name`),
    permissions: await q(`SELECT code,description FROM permissions WHERE code NOT IN ('admins.manage','roles.manage','settings.manage','audit.read') ORDER BY code`),
    logs: await q('SELECT l.id,l.action,l.entity_type,l.created_at,u.email FROM audit_logs l LEFT JOIN admin_users u ON u.id=l.actor_admin_id ORDER BY l.created_at DESC,l.id LIMIT 50 OFFSET ' + offset),
  });
}));
superRouter.post('/users', wrap(async (req, res) => {
  const d = z.object({ email: z.string().email(), password: z.string().min(12).max(200), roleId: z.string().uuid() }).parse(req.body);
  const id = (await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,$1) RETURNING id`, [d.email.toLowerCase(), hashPassword(d.password)])).rows[0].id;
  await setRole(id, d.roleId); await log(req, 'admin.create', 'admin_user', id); res.json({ ok: true });
}));
superRouter.post('/users/:id/password', wrap(async (req, res) => {
  const password = z.string().min(12).max(200).parse(req.body?.password), { id } = req.params;
  if (id === req.adminId) return res.status(409).json({ message: 'Use Change Password for your own account.' });
  // Changing the hash also ends that admin's open sessions.
  await pool.query('UPDATE admin_users SET password_hash=$2 WHERE id=$1', [id, hashPassword(password)]);
  await log(req, 'admin.password_reset', 'admin_user', id); res.json({ ok: true });
}));
superRouter.get('/system', wrap(async (_req, res) => {
  const { rows } = await pool.query("SELECT (SELECT enabled FROM system_settings WHERE key='registration_open') AS registration_open, pg_size_pretty(pg_database_size(current_database())) AS database_size, (SELECT count(*)::int FROM schema_migrations) AS migrations");
  res.json({ ...rows[0], ...(await getSettings()), email_configured: Boolean(process.env.SMTP_URL), uptime_minutes: Math.round(process.uptime() / 60) });
}));
superRouter.post('/settings', wrap(async (req, res) => {
  const d = z.object({ registration_open: z.boolean(), profile_updates_open: z.boolean(), notify_rejections: z.boolean(), session_hours: z.number().int().min(1).max(24), support_email: z.union([z.literal(''), z.string().email()]), announcement: z.string().trim().max(200) }).partial().safeParse(req.body);
  if (!d.success) return res.status(422).json({ message: 'Check the settings: 1 to 24 session hours, a valid email, up to 200 characters.' });
  const { registration_open, ...rest } = d.data;
  if (registration_open !== undefined) await pool.query("UPDATE system_settings SET enabled=$1 WHERE key='registration_open'", [registration_open]);
  await pool.query('INSERT INTO app_settings SELECT key,value FROM jsonb_each($1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [JSON.stringify(rest)]);
  await log(req, 'settings.change', 'settings', null, d.data); res.json({ ok: true });
}));
// True when this change would leave no active Super Admin. Locks the Super Admin rows so two changes cannot race.
export async function wouldRemoveLastSuper(db, id) {
  await db.query('SELECT pg_advisory_xact_lock(70012)');
  const supers = (await db.query(`SELECT u.id FROM admin_users u JOIN admin_roles ar ON ar.admin_id=u.id JOIN roles r ON r.id=ar.role_id AND r.name='super_admin' WHERE u.is_active ORDER BY u.id FOR UPDATE OF u`)).rows;
  return supers.length === 1 && supers[0].id === id;
}
superRouter.post('/users/:id', wrap(async (req, res) => {
  const { id } = req.params, { active, roleId } = req.body ?? {};
  if (id === req.adminId) return res.status(409).json({ message: 'You cannot change your own access.' });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const keepsSuper = roleId && (await db.query(`SELECT 1 FROM roles WHERE id=$1 AND name='super_admin'`, [roleId])).rowCount;
    if ((active === false || (roleId && !keepsSuper)) && await wouldRemoveLastSuper(db, id)) { await db.query('ROLLBACK'); return res.status(409).json({ message: 'This is the last active Super Admin. Make another one first.' }); }
    if (typeof active === 'boolean') await db.query('UPDATE admin_users SET is_active=$2 WHERE id=$1', [id, active]);
    if (roleId) await db.query('WITH gone AS (DELETE FROM admin_roles WHERE admin_id=$1 AND role_id<>$2) INSERT INTO admin_roles VALUES($1,$2) ON CONFLICT DO NOTHING', [id, roleId]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  await log(req, 'admin.change', 'admin_user', id, { active, roleId }); res.json({ ok: true });
}));
superRouter.post('/roles', wrap(async (req, res) => {
  const name = z.string().trim().min(2).max(40).parse(req.body?.name);
  const id = (await pool.query('INSERT INTO roles(name) VALUES($1) RETURNING id', [name])).rows[0].id;
  await log(req, 'role.create', 'role', id); res.json({ ok: true });
}));
superRouter.post('/roles/:id', wrap(async (req, res) => {
  const codes = z.array(z.string()).parse(req.body?.codes), { id } = req.params;
  if (!(await pool.query(`SELECT 1 FROM roles WHERE id=$1 AND name<>'super_admin'`, [id])).rowCount) return res.status(409).json({ message: 'This role cannot be changed.' });
  if ((await pool.query('SELECT 1 FROM admin_roles WHERE role_id=$1 AND admin_id=$2', [id, req.adminId])).rowCount) return res.status(409).json({ message: 'You cannot change a role you hold.' });
  const known = (await pool.query('SELECT code FROM permissions WHERE code=ANY($1)', [codes])).rows.map((r) => r.code);
  const unknown = codes.filter((c) => !known.includes(c));
  if (unknown.length) return res.status(422).json({ message: `Unknown permission: ${unknown.join(', ')}. Nothing was changed.` });
  await pool.query('WITH gone AS (DELETE FROM role_permissions WHERE role_id=$1 AND permission_id NOT IN (SELECT id FROM permissions WHERE code=ANY($2))) INSERT INTO role_permissions SELECT $1,id FROM permissions WHERE code=ANY($2) ON CONFLICT DO NOTHING', [id, codes]);
  await log(req, 'role.change', 'role', id, { codes }); res.json({ ok: true });
}));
