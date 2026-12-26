// Needs a disposable, migrated database in DATABASE_URL. Never point this at real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/db/crypto.js';

test.after(() => pool.end());
test('security and consent rules', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  let cookie = '';
  const call = (path, body, headers = {}) => fetch(`http://localhost:${server.address().port}/api/v1${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie, ...headers }, body: body && JSON.stringify(body) });
  const email = `t${Date.now()}@example.com`;
  await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'T')`, [email, hashPassword('test-password-123')]);
  await pool.query(`INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='admin'`, [email]);

  assert.equal((await call('/admin/overview')).status, 401);
  assert.equal((await call('/admin/login', { email, password: 'x' }, { origin: 'https://evil.example' })).status, 403);
  const login = await call('/admin/login', { email, password: 'test-password-123' });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/admin/super/team')).status, 403);

  const { data } = await (await call('/public/submissions', { fullName: 'Test Person', email: `a${email}`, graduationYear: 2020, publicProfileConsent: true })).json();
  assert.equal((await call(`/admin/submissions/${data.id}/approve`, {})).status, 409, 'unverified email');
  await pool.query('UPDATE alumni_submissions SET email_verified_at=now() WHERE id=$1', [data.id]);
  assert.equal((await call(`/admin/submissions/${data.id}/approve`, {})).status, 403, 'only super publishes registrations');
  const asSuper = (on) => pool.query(on ? `INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin'` : `DELETE FROM admin_roles a USING admin_users u, roles r WHERE a.admin_id=u.id AND a.role_id=r.id AND u.email=$1 AND r.name='super_admin'`, [email]);
  await asSuper(true);
  assert.equal((await call(`/admin/submissions/${data.id}/approve`, {})).status, 200);

  const id = (await pool.query(`INSERT INTO alumni(slug,full_name,graduation_year) VALUES($1,'No Consent',2019) RETURNING id`, [email])).rows[0].id;
  assert.equal((await call(`/admin/alumni/${id}/publish`, {})).status, 200, 'super approval publishes');
  await pool.query(`UPDATE alumni SET status='draft', public_profile_consent=FALSE WHERE id=$1`, [id]);
  assert.equal((await call(`/admin/alumni/${id}/publish`, {})).status, 409, 'withdrawn stays hidden');
  await asSuper(false);
  assert.equal((await call(`/admin/alumni/${id}/publish`, {})).status, 403, 'normal admin cannot publish');
  assert.equal((await call(`/admin/alumni/${id}/contact`)).status, 200, 'admins may view contacts');
});

test('public directory and batches respond', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  try {
    for (const p of ['alumni?q=a&sort=newest&company=x', 'alumni', 'batches']) assert.equal((await fetch(`http://localhost:${server.address().port}/api/v1/public/${p}`)).status, 200, p);
  } finally { server.close(); }
});

test('admin records: create, details, duplicates, filtered export', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/v1/admin`;
  try {
    const email = `s${Date.now()}@example.com`;
    await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'S')`, [email, hashPassword('test-password-123')]);
    await pool.query(`INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin'`, [email]);
    let cookie = '';
    const call = (path, body) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = (await call('/login', { email, password: 'test-password-123' })).headers.get('set-cookie').split(';')[0];
    const { id } = await (await call('/records', { full_name: 'New Person', graduation_year: 2021 })).json();
    assert.equal((await call(`/records/${id}/details`, { items: [{ kind: 'skill', title: 'SQL', start_year: '' }] })).status, 200);
    assert.equal((await (await call(`/records/${id}/details`)).json()).data.length, 1);
    for (const p of ['/records', '/records/duplicates', '/transfer/export?batch=2021', '/transfer/history', '/overview']) assert.equal((await call(p)).status, 200, p);
  } finally { server.close(); }
});

test('health, map filters, analytics, settings and permissions', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/v1`;
  try {
    const email = `p${Date.now()}@example.com`;
    await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'P')`, [email, hashPassword('test-password-123')]);
    await pool.query(`INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin'`, [email]);
    let cookie = '';
    const call = (path, body) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = (await call('/admin/login', { email, password: 'test-password-123' })).headers.get('set-cookie').split(';')[0];
    for (const p of ['/health', '/public/maps/world?batch=2020', '/public/maps/india?company=x', '/admin/analytics', '/admin/super/system', '/admin/super/team']) assert.equal((await call(p)).status, 200, p);
    await call('/admin/super/settings', { registration_open: false });
    assert.equal((await call('/public/submissions', {})).status, 403);
    await call('/admin/super/settings', { registration_open: true });
    assert.equal((await call('/public/submissions', {})).status, 422);
  } finally { server.close(); }
});

test('directory filters work alone and together, on partial text', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  try {
    const tag = `Z${Date.now()}`;
    await pool.query(`INSERT INTO alumni(slug,full_name,graduation_year,city,country,designation,company,status,public_profile_consent) VALUES($1,$1,2017,'Shimla','India','Senior Engineer',$1,'published',TRUE)`, [tag]);
    const find = async (query) => (await (await fetch(`http://localhost:${server.address().port}/api/v1/public/alumni?company=${tag}&${query}`)).json()).data.length;
    for (const q of ['', 'batch=201', 'place=shim', 'place=ind', 'designation=engin', 'batch=2017&place=shimla&designation=senior']) assert.equal(await find(q), 1, q);
    for (const q of ['batch=2018', 'place=delhi', 'batch=2017&designation=manager']) assert.equal(await find(q), 0, q);
  } finally { server.close(); }
});

test('contact permissions, import preview token, duplicate submissions, exact place links', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/v1`;
  try {
    const tag = `c${Date.now()}`, email = `${tag}@example.com`;
    const role = (await pool.query('INSERT INTO roles(name) VALUES($1) RETURNING id', [tag])).rows[0].id;
    await pool.query(`INSERT INTO role_permissions SELECT $1,id FROM permissions WHERE code IN ('alumni.contact.update','alumni.import')`, [role]);
    const user = (await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'C') RETURNING id`, [email, hashPassword('test-password-123')])).rows[0].id;
    await pool.query('INSERT INTO admin_roles VALUES($1,$2)', [user, role]);
    let cookie = '';
    const call = (path, body) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = (await call('/admin/login', { email, password: 'test-password-123' })).headers.get('set-cookie').split(';')[0];
    const id = (await pool.query('INSERT INTO alumni(slug,full_name,graduation_year) VALUES($1,$1,2000) RETURNING id', [tag])).rows[0].id;
    assert.equal((await call(`/admin/contact/${id}`, { email })).status, 200);
    assert.equal((await (await call(`/admin/contact/${id}`)).json()).email, '', 'update permission does not reveal');
    const form = { fullName: 'Twice Sent', email: `two${email}`, graduationYear: 2020, publicProfileConsent: true };
    const first = await (await call('/public/submissions', form)).json(), second = await (await call('/public/submissions', form)).json();
    assert.equal(first.data.id, second.data.id);
    assert.equal((await call('/public/alumni?country=uk')).status, 200);
  } finally { server.close(); }
});

test('request protection, last Super Admin, consent withdrawal and evidence', async () => {
  const { app } = await import('../src/app.js');
  const { wouldRemoveLastSuper } = await import('../src/modules/admin/super.routes.js');
  const { makeToken } = await import('../src/db/mail.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/v1`;
  const post = (path, body, headers = { 'X-Requested-With': 'fetch' }) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    assert.equal((await post('/public/submissions', {}, {})).status, 403, 'no header');
    assert.equal((await post('/public/submissions', {}, { 'X-Requested-With': 'fetch', 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const supers = (await db.query(`SELECT u.id FROM admin_users u JOIN admin_roles ar ON ar.admin_id=u.id JOIN roles r ON r.id=ar.role_id AND r.name='super_admin' WHERE u.is_active ORDER BY u.id`)).rows.map((r) => r.id);
      await db.query('UPDATE admin_users SET is_active=FALSE WHERE id=ANY($1)', [supers.slice(1)]);
      assert.equal(await wouldRemoveLastSuper(db, supers[0]), true);
    } finally { await db.query('ROLLBACK'); db.release(); }
    const tag = `w${Date.now()}`;
    const id = (await pool.query(`INSERT INTO alumni(slug,full_name,graduation_year,status,public_profile_consent) VALUES($1,$1,2010,'published',TRUE) RETURNING id`, [tag])).rows[0].id;
    assert.equal((await post('/public/withdraw-confirm', { token: 'bad' })).status, 422);
    assert.equal((await post('/public/withdraw-confirm', { token: makeToken('withdraw', id, 1) })).status, 200);
    const a = (await pool.query('SELECT status,public_profile_consent FROM alumni WHERE id=$1', [id])).rows[0];
    assert.deepEqual(a, { status: 'draft', public_profile_consent: false });
    const c = (await pool.query('SELECT granted,source,consent_version FROM alumni_consents WHERE alumni_id=$1 ORDER BY id DESC LIMIT 1', [id])).rows[0];
    assert.equal(c.granted, false); assert.match(c.source, /withdrawn/); assert.equal(c.consent_version, 'withdrawal-v1');
  } finally { server.close(); }
});

test('archive, restore, guarded delete, merge, redirect and search', async () => {
  const { app } = await import('../src/app.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api/v1`;
  try {
    const email = `m${Date.now()}@example.com`;
    await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'M')`, [email, hashPassword('test-password-123')]);
    await pool.query(`INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin'`, [email]);
    let cookie = '';
    const call = (path, body) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = (await call('/admin/login', { email, password: 'test-password-123' })).headers.get('set-cookie').split(';')[0];
    const tag = `Merge${Date.now()}`;
    const make = async (slug, city, status) => (await pool.query(`INSERT INTO alumni(slug,full_name,graduation_year,city,company,status,public_profile_consent) VALUES($1,$2,2012,$3,'Acme',$4,TRUE) RETURNING id`, [slug, tag, city, status])).rows[0].id;
    const keep = await make(`${tag}-a`, null, 'published'), gone = await make(`${tag}-b`, 'Pune', 'draft');
    await pool.query(`INSERT INTO alumni_details(alumni_id,kind,title) VALUES($1,'skill','SQL')`, [gone]);
    const found = await (await call(`/admin/records?q=${tag}`)).json();
    assert.equal(found.total, 2); assert.equal(found.pages, 1);
    assert.ok((await (await call('/admin/records/duplicates')).json()).data.some((d) => d.a.full_name === tag));
    assert.equal((await call('/admin/records/merge', { keepId: keep, mergeId: gone })).status, 200);
    const k = (await pool.query('SELECT city FROM alumni WHERE id=$1', [keep])).rows[0];
    assert.equal(k.city, 'Pune');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM alumni_details WHERE alumni_id=$1', [keep])).rows[0].n, 1);
    assert.equal((await pool.query('SELECT status FROM alumni WHERE id=$1', [gone])).rows[0].status, 'archived');
    const viaOld = await (await fetch(`${base}/public/alumni?slug=${tag}-b`)).json();
    assert.equal(viaOld.data[0]?.slug, `${tag}-a`, 'old address redirects');
    assert.equal((await call(`/admin/records/${gone}/delete`, { confirm: 'wrong' })).status, 422);
    assert.equal((await call(`/admin/records/${keep}/delete`, { confirm: tag })).status, 409, 'must archive first');
    assert.equal((await call(`/admin/records/${gone}/restore`, {})).status, 200);
    assert.equal((await pool.query('SELECT status FROM alumni WHERE id=$1', [gone])).rows[0].status, 'draft');
    await call(`/admin/records/${gone}/archive`, {});
    assert.equal((await call(`/admin/records/${gone}/delete`, { confirm: tag })).status, 200);
    assert.equal((await pool.query('SELECT 1 FROM alumni WHERE id=$1', [gone])).rowCount, 0);
    const log = (await pool.query(`SELECT metadata FROM audit_logs WHERE action='alumni.delete' AND metadata->>'name'=$1`, [tag])).rows[0];
    assert.equal(log.metadata.name, tag);
  } finally { server.close(); }
});
