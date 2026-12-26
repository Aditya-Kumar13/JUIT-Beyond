import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pool } from '../../db/pool.js';
import { decrypt, hashPassword, lookup } from '../../db/crypto.js';
import { checkToken, makeToken, sendLink } from '../../db/mail.js';
import { MAX_IMAGE_BYTES, sniffImage } from '../../lib/validate.js';
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const isId = (v) => /^[0-9a-f-]{36}$/i.test(v);
const limit = () => rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 });
const one = async (sql, v) => (await pool.query(sql, v)).rows[0];
const expired = (res) => res.status(422).json({ message: 'This link is invalid or has expired.' });

export const publicFeatures = Router();
// Withdrawal of public-profile consent: the person proves they own the email, then the profile is unpublished.
publicFeatures.post('/withdraw-request', limit(), wrap(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const a = email && await one(`SELECT a.id FROM alumni a JOIN alumni_contacts c ON c.alumni_id=a.id WHERE c.email_lookup_hash=$1 AND a.public_profile_consent`, [lookup(email)]);
  if (a) sendLink(email, 'Confirm removing your JUIT Beyond profile', '/withdraw-consent', makeToken('withdraw', a.id, 24));
  res.json({ ok: true }); // same reply whether or not an email is on file
}));
publicFeatures.post('/withdraw-confirm', limit(), wrap(async (req, res) => {
  const token = String(req.body?.token), id = token.split('.')[0];
  if (!isId(id) || !checkToken('withdraw', token)) return expired(res);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.consent_source','withdrawn by the alumnus through an emailed link',true), set_config('app.consent_version','withdrawal-v1',true)");
    await db.query("UPDATE alumni SET public_profile_consent=FALSE, status=CASE WHEN status='published' THEN 'draft' ELSE status END, updated_at=now() WHERE id=$1", [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  res.json({ ok: true });
}));
publicFeatures.post('/verify', limit(), wrap(async (req, res) => {
  const token = String(req.body?.token), id = token.split('.')[0];
  if (!isId(id) || !checkToken('verify', token)) return expired(res);
  await pool.query('UPDATE alumni_submissions SET email_verified_at=coalesce(email_verified_at,now()) WHERE id=$1', [id]);
  res.json({ ok: true });
}));
publicFeatures.post('/forgot', limit(), wrap(async (req, res) => {
  const u = await one('SELECT id,email,password_hash FROM admin_users WHERE email=$1 AND is_active', [String(req.body?.email).toLowerCase()]);
  if (u) sendLink(u.email, 'Reset your JUIT Beyond password', '/reset-password', makeToken('reset', u.id, 1, u.password_hash));
  res.json({ ok: true }); // same reply whether or not the account exists
}));
publicFeatures.post('/reset', limit(), wrap(async (req, res) => {
  const token = String(req.body?.token), password = String(req.body?.password || ''), id = token.split('.')[0];
  if (password.length < 12 || password.length > 200) return res.status(422).json({ message: 'Use 12 to 200 characters.' });
  const u = isId(id) && await one('SELECT password_hash FROM admin_users WHERE id=$1 AND is_active', [id]);
  if (!u || !checkToken('reset', token, u.password_hash)) return expired(res);
  await pool.query('UPDATE admin_users SET password_hash=$2 WHERE id=$1', [id, hashPassword(password)]);
  res.json({ ok: true });
}));
// Built-in sign-up was replaced by Google Forms. Earlier sign-ups stay in event_signups and admins can still read them.
publicFeatures.post('/events/:id/signup', (_req, res) => res.status(410).json({ message: 'Sign-up has moved. Use the registration link on the event page.' }));
publicFeatures.get('/photos/:id', wrap(async (req, res) => {
  const url = `/api/v1/public/photos/${req.params.id}`;
  const p = isId(req.params.id) && await one(`SELECT mime,data FROM photos WHERE id=$1 AND EXISTS(SELECT 1 FROM posts WHERE image_url=$2 AND published)`, [req.params.id, url]);
  if (!p) return res.sendStatus(404);
  res.type(p.mime).send(p.data);
}));

export const adminFeatures = Router();
const PHOTOS = '/api/v1/public/photos/';
const forbidden = (res) => res.status(403).json({ message: 'You do not have permission for this.' });
const postFor = async (req, res) => {
  const { type, id } = req.params;
  const row = isId(id) && type === 'post' && await one('SELECT image_url AS old,kind FROM posts WHERE id=$1', [id]);
  if (!row) { res.status(404).json({ message: 'Not found.' }); return null; }
  if (!req.can(row.kind === 'event' ? 'events.manage' : 'stories.manage')) { forbidden(res); return null; }
  return row;
};
const drop = (url) => url?.startsWith(PHOTOS) && pool.query('DELETE FROM photos WHERE id=$1', [url.slice(PHOTOS.length)]);
const audit = (req, action) => pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,$2,'post',$3,$4)`, [req.adminId, action, req.params.id, req.ip]);
adminFeatures.post('/photo/:type/:id', express.raw({ type: 'application/octet-stream', limit: MAX_IMAGE_BYTES }), wrap(async (req, res) => {
  const row = await postFor(req, res); if (!row) return;
  const mime = Buffer.isBuffer(req.body) && sniffImage(req.body);
  if (!mime) return res.status(422).json({ message: 'Use a JPG, PNG or WebP image up to 4 MB.' });
  // The file name is never used: the image is stored in the database under a random id.
  const photo = await one('INSERT INTO photos(mime,data) VALUES($1,$2) RETURNING id', [mime, req.body]);
  await pool.query('UPDATE posts SET image_url=$2 WHERE id=$1', [req.params.id, PHOTOS + photo.id]);
  await drop(row.old);
  await audit(req, 'post.photo');
  res.json({ ok: true, url: PHOTOS + photo.id });
}));
adminFeatures.post('/photo/:type/:id/remove', wrap(async (req, res) => {
  const row = await postFor(req, res); if (!row) return;
  await pool.query('UPDATE posts SET image_url=NULL WHERE id=$1', [req.params.id]);
  await drop(row.old);
  await audit(req, 'post.photo.remove');
  res.json({ ok: true });
}));
adminFeatures.get('/signups/:id', wrap(async (req, res) => {
  if (!req.can('events.manage')) return res.status(403).json({ message: 'You do not have permission for this.' });
  if (!isId(req.params.id)) return res.json({ data: [] });
  await pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,'signups.read','post',$2,$3)`, [req.adminId, req.params.id, req.ip]);
  const { rows } = await pool.query('SELECT name,email_ciphertext FROM event_signups WHERE post_id=$1 ORDER BY created_at', [req.params.id]);
  res.json({ data: rows.map((r) => ({ name: r.name, email: decrypt(r.email_ciphertext) })) });
}));
