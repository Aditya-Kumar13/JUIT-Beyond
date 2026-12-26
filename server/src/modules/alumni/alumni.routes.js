import { FILTER_DEGREES } from '../../lib/degree.js';
import { Router } from 'express';
import { pool } from '../../db/pool.js';
export const alumniRouter = Router();

// Public projection intentionally excludes email and phone.
alumniRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page ?? '1', 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(req.query.limit ?? '12', 10) || 12));
    const offset = (page - 1) * limit;
    const values = []; const where = ["a.status = 'published'", 'a.public_profile_consent = TRUE'];
    // An old address (for example from a merged record) resolves to the current profile.
    if (req.query.slug) { const moved = (await pool.query('SELECT a.slug FROM alumni_slug_history h JOIN alumni a ON a.id=h.alumni_id WHERE h.slug=$1', [String(req.query.slug)])).rows[0]; values.push(moved?.slug ?? String(req.query.slug)); where.push(`a.slug = $${values.length}`); }
    if (/^[0-9a-f-]{36}$/i.test(req.query.department)) { values.push(req.query.department); where.push(`a.department_id = $${values.length}`); }
    if (FILTER_DEGREES.includes(req.query.degree)) { values.push(req.query.degree); where.push(`a.juit_degree_level = $${values.length}`); }
    // Every filter is optional, matches part of the text, and combines with the others.
    for (const k of ['country', 'city']) if (req.query[k]) { values.push(String(req.query[k]).toLowerCase()); where.push(`lower(trim(a.${k})) = $${values.length}`); }
    const partial = { batch: ['a.graduation_year::text'], place: ['a.city', 'a.country'], designation: ['a.designation'], company: ['a.company'] };
    for (const [key, columns] of Object.entries(partial)) {
      const term = String(req.query[key] || '').trim().slice(0, 100);
      if (term) { values.push(`%${term}%`); where.push(`(${columns.map((c) => `${c} ILIKE $${values.length}`).join(' OR ')})`); }
    }
    if (req.query.q) { values.push(`%${String(req.query.q).slice(0,100)}%`); where.push(`(a.full_name ILIKE $${values.length} OR a.company ILIKE $${values.length} OR a.designation ILIKE $${values.length} OR EXISTS(SELECT 1 FROM alumni_details x WHERE x.alumni_id=a.id AND x.kind='skill' AND x.title ILIKE $${values.length}))`); }
    const sql = `SELECT a.id, a.slug, a.full_name, a.graduation_year, d.name AS department, a.designation, a.company, a.city, a.country, a.higher_education, a.juit_degree_level, a.linkedin_url, a.biography, a.industry, (SELECT coalesce(json_agg(json_build_object('kind',x.kind,'title',x.title,'organisation',x.organisation,'start_year',x.start_year,'end_year',x.end_year) ORDER BY x.start_year DESC NULLS LAST),'[]') FROM alumni_details x WHERE x.alumni_id=a.id) AS details FROM alumni a LEFT JOIN departments d ON d.id=a.department_id WHERE ${where.join(' AND ')} ORDER BY ${req.query.sort === 'newest' ? 'a.graduation_year DESC,' : ''} a.full_name LIMIT ${limit + 1} OFFSET ${offset}`;
    const result = await pool.query(sql, values);
    // One extra row is fetched only to say whether another page exists.
    res.json({ success:true, data:result.rows.slice(0, limit), pagination:{ page, limit, hasMore: result.rows.length > limit } });
  } catch (err) { next(err); }
});
