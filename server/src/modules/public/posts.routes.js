import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { slugify } from '../../db/crypto.js';
import { isGoogleFormUrl } from '../../lib/validate.js';
const cols = `id,image_url,kind,slug,title,body,published,event_date::text AS event_date,featured,created_at,(SELECT json_build_object('slug',a.slug,'name',a.full_name,'batch',a.graduation_year) FROM alumni a WHERE a.id=posts.alumni_id AND a.status=\'published\' AND a.public_profile_consent) AS person`;
const order = 'ORDER BY featured DESC, posts.event_date DESC NULLS LAST, created_at DESC LIMIT 100';
// Event-only columns are read separately, so stories and achievements never depend on them.
async function withEventFields(rows) {
  const ids = rows.filter((p) => p.kind === 'event').map((p) => p.id);
  if (!ids.length) return rows;
  const extra = (await pool.query('SELECT id,event_time,location,category,google_form_url,registration_enabled FROM posts WHERE id=ANY($1::uuid[])', [ids])).rows;
  return rows.map((p) => ({ ...p, ...extra.find((e) => e.id === p.id) }));
}
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
export const publicPosts = Router();
publicPosts.get('/', wrap(async (req, res) => {
  const { kind = null, slug = null, alumni = null } = req.query;
  const { rows } = await pool.query(`SELECT ${cols} FROM posts WHERE published AND ($1::text IS NULL OR kind=$1) AND ($2::text IS NULL OR slug=$2) AND ($3::text IS NULL OR alumni_id=(SELECT a.id FROM alumni a WHERE a.slug=$3 AND a.status='published' AND a.public_profile_consent)) ${order}`, [kind, slug, alumni]);
  res.json({ data: await withEventFields(rows) });
}));
export const adminPosts = Router();
const perm = (kind) => kind === 'event' ? 'events.manage' : 'stories.manage';
const schema = z.object({ kind: z.enum(['story', 'achievement', 'event']), title: z.string().trim().min(3).max(160), body: z.string().trim().min(1).max(20000), eventDate: z.union([z.string().date(), z.literal('')]), published: z.boolean(), featured: z.boolean().default(false), alumniSlug: z.string().trim().max(200).default(''), eventTime: z.string().regex(/^(\d\d:\d\d)?$/).default(''), location: z.string().trim().max(200).default(''),
  // Left out means "keep what is stored"; an empty string removes it.
  category: z.string().trim().max(60).optional(), googleFormUrl: z.string().trim().max(500).optional().refine((v) => !v || isGoogleFormUrl(v)) })
  .refine((d) => d.kind !== 'event' || d.eventDate);
const log = (req, action, id) => pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,entity_id,ip_address) VALUES($1,$2,'post',$3,$4)`, [req.adminId, action, id, req.ip]);
const allowed = async (req, id) => { const p = (await pool.query('SELECT kind FROM posts WHERE id=$1', [id])).rows[0]; return p && req.can(perm(p.kind)); };
const denied = (res) => res.status(403).json({ message: 'You do not have permission for this.' });
adminPosts.get('/', wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT ${cols} FROM posts ${order}`);
  res.json({ data: await withEventFields(rows.filter((p) => req.can(perm(p.kind)))), kinds: ['story', 'achievement', 'event'].filter((k) => req.can(perm(k))) });
}));
const save = wrap(async (req, res) => {
  const p = schema.safeParse(req.body), { id } = req.params;
  if (!p.success) return res.status(422).json({ message: p.error.issues.some((i) => i.path[0] === 'googleFormUrl') ? 'Use a Google Forms link that starts with https://docs.google.com/forms/ or https://forms.gle/.' : 'Add a title (3+ characters) and text. Events also need a date.' });
  const d = p.data;
  if (!req.can(perm(d.kind)) || (id && !(await allowed(req, id)))) return denied(res);
  // Accepts a full profile link or just its last part.
  const person = d.alumniSlug.replace(/\/+$/, '').split('/').pop();
  const alum = person ? (await pool.query('SELECT id FROM alumni WHERE slug=$1', [person])).rows[0] : null;
  if (person && !alum) return res.status(422).json({ message: 'No alumni profile matches that link.' });
  const values = [d.kind, d.title, d.body, d.eventDate || null, d.published, d.featured, alum?.id ?? null];
  const r = id
    ? await pool.query('UPDATE posts SET kind=$1,title=$2,body=$3,event_date=$4,published=$5,featured=$6,alumni_id=$7 WHERE id=$8 RETURNING id', [...values, id])
    : await pool.query('INSERT INTO posts(kind,title,body,event_date,published,featured,alumni_id,slug) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [...values, slugify(d.title)]);
  if (!r.rows[0]) return res.status(404).json({ message: 'Not found.' });
  if (d.kind === 'event') await pool.query(`UPDATE posts SET event_time=$1,location=$2,category=coalesce($3,category),google_form_url=CASE WHEN $4::text IS NULL THEN google_form_url ELSE nullif($4,'') END WHERE id=$5`, [d.eventTime, d.location, d.category ?? null, d.googleFormUrl ?? null, r.rows[0].id]);
  await log(req, id ? 'post.update' : 'post.create', r.rows[0].id); res.json({ ok: true, id: r.rows[0].id });
});
// Lets an editor see the poster of an unpublished post. The public photo route serves published ones only.
adminPosts.get('/:id/poster', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id) || !(await allowed(req, req.params.id))) return denied(res);
  const p = (await pool.query(`SELECT ph.mime,ph.data FROM posts p JOIN photos ph ON p.image_url='/api/v1/public/photos/'||ph.id WHERE p.id=$1`, [req.params.id])).rows[0];
  if (!p) return res.sendStatus(404);
  res.set('Cache-Control', 'no-store').type(p.mime).send(p.data);
}));
adminPosts.post('/', save);
adminPosts.post('/:id', (req, res, next) => /^[0-9a-f-]{36}$/i.test(req.params.id) ? save(req, res, next) : res.status(404).json({ message: 'Not found.' }));
adminPosts.post('/:id/delete', wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id) || !(await allowed(req, req.params.id))) return denied(res);
  const gone = (await pool.query('DELETE FROM posts WHERE id=$1 RETURNING image_url', [req.params.id])).rows[0];
  if (gone?.image_url?.startsWith('/api/v1/public/photos/')) await pool.query('DELETE FROM photos WHERE id=$1', [gone.image_url.split('/').pop()]);
  await log(req, 'post.delete', req.params.id); res.json({ ok: true });
}));
