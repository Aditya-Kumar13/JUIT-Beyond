import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/db/crypto.js';

test('alumni detail and analytics are admin only and accurate', async () => {
  const email = `d${Date.now()}@x.test`, server = app.listen(0), base = `http://localhost:${server.address().port}/api/v1/admin`;
  try {
    await pool.query('INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,$1)', [email, hashPassword('test-password-123')]);
    await pool.query("INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin'", [email]);
    const id = (await pool.query("INSERT INTO alumni(slug,full_name,graduation_year,city,country) VALUES($1,'Detail Person',1999,'Shimla','India') RETURNING id", [email])).rows[0].id;
    assert.equal((await fetch(`${base}/records/${id}/profile`)).status, 401);
    const login = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ email, password: 'test-password-123' }) });
    const get = (p) => fetch(base + p, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } });
    const { data } = await (await get(`/records/${id}/profile`)).json();
    assert.equal(data.full_name, 'Detail Person'); assert.equal(data.email, ''); assert.ok('created_at' in data);
    assert.equal((await get('/records/00000000-0000-4000-8000-000000000000/profile')).status, 404);
    const stats = await (await get('/analytics')).json();
    assert.equal(stats.totals.total, (await pool.query('SELECT count(*)::int n FROM alumni')).rows[0].n);
    assert.ok(stats.states.some((s) => s.label === 'Himachal Pradesh'), JSON.stringify(stats.states));
    assert.equal((await (await get('/analytics?to=2000-01-01')).json()).totals.total, 0);
    assert.equal((await get('/analytics?from=bad')).status, 422);
    const [role] = (await pool.query("SELECT r.id,(SELECT count(*)::int FROM role_permissions p WHERE p.role_id=r.id) n FROM roles r WHERE name='admin'")).rows;
    const bad = await fetch(`${base}/super/roles/${role.id}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch', cookie: login.headers.get('set-cookie').split(';')[0] }, body: JSON.stringify({ codes: ['alumni.raed'] }) });
    assert.equal(bad.status, 422);
    assert.equal((await pool.query('SELECT count(*)::int n FROM role_permissions WHERE role_id=$1', [role.id])).rows[0].n, role.n);
  } finally { server.close(); }
});
