import { Router } from 'express';
import { pool } from '../../db/pool.js';
import { indianStates, resolve } from '../../db/geo.js';
export const mapsRouter = Router();
const live = `status='published' AND public_profile_consent`;
const t = (v) => String(v ?? '').trim().slice(0, 100);
// Optional filters, combined. Only published profiles with consent are ever counted.
function where(q) {
  const v = [], w = [live];
  if (/^\d{4}$/.test(t(q.batch))) { v.push(Number(q.batch)); w.push(`graduation_year=$${v.length}`); }
  if (/^[0-9a-f-]{36}$/i.test(t(q.department))) { v.push(q.department); w.push(`department_id=$${v.length}`); }
  for (const k of ['company', 'industry']) if (t(q[k])) { v.push(`%${t(q[k])}%`); w.push(`coalesce(${k},'') ILIKE $${v.length}`); }
  return { v, sql: w.join(' AND ') };
}
const pairs = async (q) => { const f = where(q); return (await pool.query(`SELECT min(city) AS city, min(country) AS country, count(*)::int AS n FROM alumni WHERE ${f.sql} GROUP BY lower(trim(city)), lower(trim(country))`, f.v)).rows; };
const cityKey = (r) => `${r.country.code}|${r.city.stateCode}|${r.city.name}`;
// Counts only: no names, contacts or exact points. A city is shown at its centre.
mapsRouter.get('/maps/:scope', async (req, res, next) => {
  try {
    const india = req.params.scope === 'india';
    if (!india && req.params.scope !== 'world') return res.status(404).json({ message: 'Not found.' });
    const countries = new Map(), cities = new Map(), states = new Map();
    let total = 0, unresolved = 0;
    for (const p of await pairs(req.query)) {
      const r = resolve(p.city, p.country);
      if (india && r.country?.code !== 'IN') { if (!r.country) unresolved += p.n; continue; }
      total += p.n;
      if (!r.country) { unresolved += p.n; continue; }
      const c = countries.get(r.country.code) ?? countries.set(r.country.code, { ...r.country, count: 0 }).get(r.country.code); c.count += p.n;
      if (r.state) { const s = states.get(r.state.code) ?? states.set(r.state.code, { ...r.state, count: 0 }).get(r.state.code); s.count += p.n; }
      if (r.city) { const k = cityKey(r), x = cities.get(k) ?? cities.set(k, { name: r.city.name, country: r.country.name, code: r.country.code, state: r.state?.name ?? null, stateCode: r.city.stateCode, stateName: r.city.stateName, lat: r.city.lat, lng: r.city.lng, count: 0 }).get(k); x.count += p.n; }
    }
    const by = (m) => [...m.values()].sort((a, b) => b.count - a.count);
    res.json(india ? { total, unresolved, states: by(states), allStates: indianStates().map((s) => s.name).sort(), cities: by(cities) } : { total, unresolved, countries: by(countries), cities: by(cities) });
  } catch (e) { next(e); }
});
// The people in one place, with public profile fields only.
mapsRouter.get('/map-alumni', async (req, res, next) => {
  try {
    const { type } = req.query, labels = [];
    for (const p of await pairs(req.query)) {
      const r = resolve(p.city, p.country);
      const hit = type === 'country' ? r.country?.code === t(req.query.code)
        : type === 'state' ? r.state?.name === t(req.query.state)
        : type === 'city' ? r.city && `${r.country.code}|${r.city.name}` === `${t(req.query.code)}|${t(req.query.city)}`
          // Optional, so older links that name only the city keep working.
          && (!t(req.query.stateCode) || r.city.stateCode === t(req.query.stateCode)) : false;
      if (hit) labels.push(`${String(p.city ?? '').trim().toLowerCase()}|${String(p.country ?? '').trim().toLowerCase()}`);
    }
    if (!['country', 'state', 'city'].includes(type)) return res.status(422).json({ message: 'Choose a country, state or city.' });
    if (!labels.length) return res.json({ data: [], total: 0 });
    const f = where(req.query), page = Math.max(1, parseInt(req.query.page, 10) || 1);
    f.v.push(labels);
    const { rows } = await pool.query(`SELECT slug,full_name,graduation_year,(SELECT name FROM departments d WHERE d.id=alumni.department_id) AS department,designation,company,city,country,linkedin_url,juit_degree_level,count(*) OVER()::int AS total FROM alumni WHERE ${f.sql} AND lower(trim(coalesce(city,'')))||'|'||lower(trim(coalesce(country,''))) = ANY($${f.v.length}) ORDER BY full_name LIMIT 30 OFFSET ${30 * (page - 1)}`, f.v);
    res.json({ data: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0 });
  } catch (e) { next(e); }
});
