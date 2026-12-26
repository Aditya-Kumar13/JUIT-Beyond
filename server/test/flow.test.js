// The whole journey through the real API. Needs a disposable, migrated database. Never point this at real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/db/crypto.js';

test('import, re-import, contact privacy and event publishing', async (t) => {
  const server = app.listen(0), base = `http://localhost:${server.address().port}/api/v1`;
  t.after(async () => { server.close(); await pool.end(); });
  const tag = `flow${Date.now()}`, name = `Example Alumni ${tag}`;
  const session = async (role, codes) => {
    const email = `${tag}-${Math.random().toString(36).slice(2)}@example.com`;
    const user = (await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'F') RETURNING id`, [email, hashPassword('test-password-123')])).rows[0].id;
    let roleName = role;
    if (codes) {
      roleName = email;
      await pool.query('INSERT INTO roles(name) VALUES($1)', [roleName]);
      await pool.query('INSERT INTO role_permissions SELECT r.id,p.id FROM roles r, permissions p WHERE r.name=$1 AND p.code=ANY($2)', [roleName, codes]);
    }
    await pool.query('INSERT INTO admin_roles SELECT $1,id FROM roles WHERE name=$2', [user, roleName]);
    const login = await fetch(`${base}/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ email, password: 'test-password-123' }) });
    assert.equal(login.status, 200, `${role} can sign in`);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    return (path, body, type = 'application/json') => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': type, cookie }, body: body && (type === 'application/json' ? JSON.stringify(body) : body) });
  };
  const admin = await session('admin'), boss = await session('super_admin'), limited = await session('limited', ['alumni.read']);
  const file = async (email, phone) => { const w = new ExcelJS.Workbook(), s = w.addWorksheet('a'); s.addRow(['Name of Student', 'Pass Out Year', 'Email', 'Phone']); s.addRow([name, 2020, email, phone]); return Buffer.from(await w.xlsx.writeBuffer()); };
  const wait = async (id) => { for (let i = 0; i < 100; i++) { const j = await (await boss(`/admin/transfer/jobs/${id}`)).json(); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 100)); } throw new Error('import did not finish'); };
  const load = async (buffer) => {
    const preview = await (await boss('/admin/transfer/preview?mode=update&name=a.xlsx', buffer, 'application/octet-stream')).json();
    assert.equal((await boss(`/admin/transfer/jobs/${preview.jobId}/confirm`, buffer, 'application/octet-stream')).status, 202);
    return { preview, job: await wait(preview.jobId) };
  };
  const stored = async () => (await pool.query('SELECT id FROM alumni WHERE full_name=$1', [name])).rows;

  const first = await load(await file(`old.${tag}@example.com`, '9000000001'));
  assert.equal(first.job.added, 1);
  const [{ id }] = await stored();
  const second = await load(await file(`new.${tag}@example.com`, '9000000002'));
  assert.equal(second.preview.counts.update, 1);
  assert.deepEqual([second.job.added, second.job.updated], [0, 1]);
  assert.deepEqual(await stored(), [{ id }], 'same record, no duplicate');
  assert.equal((await load(await file(`new.${tag}@example.com`, '9000000002'))).job.unchanged, 1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM import_changes WHERE alumni_id=$1', [id])).rows[0].n, 1, 'previous values were kept');

  for (const call of [admin, boss]) {
    assert.deepEqual(await (await call(`/admin/alumni/${id}/contact?field=email`)).json(), { email: `new.${tag}@example.com` });
    assert.deepEqual(await (await call(`/admin/alumni/${id}/contact?field=phone`)).json(), { phone: '9000000002' });
  }
  for (const field of ['email', 'phone']) {
    assert.equal((await limited(`/admin/alumni/${id}/contact?field=${field}`)).status, 403);
    assert.equal((await fetch(`${base}/admin/alumni/${id}/contact?field=${field}`)).status, 401);
  }
  const listed = (await (await limited(`/admin/records?q=${tag}`)).json()).data[0];
  assert.ok(!('email' in listed) && !('phone' in listed));

  await pool.query(`UPDATE alumni SET status='published',public_profile_consent=TRUE,city='Noida',country='India' WHERE id=$1`, [id]);
  for (const path of [`/public/alumni?q=${tag}`, '/public/map-alumni?type=state&state=Uttar%20Pradesh']) {
    const body = await (await fetch(base + path)).text();
    assert.ok(!body.includes(`new.${tag}`) && !body.includes('9000000002'), path);
  }

  // An import that cannot take the lock is rolled back as a whole.
  const holder = await pool.connect();
  await holder.query('BEGIN'); await holder.query('SELECT pg_advisory_xact_lock(70011)');
  const blocked = await load(await file(`third.${tag}@example.com`, '9000000003'));
  await holder.query('ROLLBACK'); holder.release();
  assert.equal(blocked.job.status, 'failed');
  assert.deepEqual(await (await boss(`/admin/alumni/${id}/contact`)).json(), { email: `new.${tag}@example.com` });

  const event = { kind: 'event', title: `Meet ${tag}`, body: 'Test event', eventDate: '2099-01-01', published: false };
  assert.equal((await boss('/admin/posts', { ...event, googleFormUrl: 'https://evil.example/forms' })).status, 422);
  const { id: eventId } = await (await boss('/admin/posts', { ...event, googleFormUrl: 'https://forms.gle/abc123' })).json();
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), octet = 'application/octet-stream';
  assert.equal((await boss(`/admin/photo/post/${eventId}`, Buffer.from('<svg></svg>'), octet)).status, 422);
  assert.equal((await boss(`/admin/photo/post/${eventId}`, Buffer.alloc(5 * 1024 * 1024, 1), octet)).status, 413);
  assert.equal((await limited(`/admin/photo/post/${eventId}`, png, octet)).status, 403);
  const { url } = await (await boss(`/admin/photo/post/${eventId}`, png, octet)).json();
  const origin = base.replace('/api/v1', '');
  assert.equal((await fetch(origin + url)).status, 404, 'draft posters are private');
  assert.equal((await boss(`/admin/posts/${eventId}/poster`)).status, 200, 'editors can still see them');
  const find = async () => (await (await fetch(`${base}/public/posts?kind=event`)).json()).data.find((e) => e.id === eventId);
  assert.equal(await find(), undefined);
  // Editing without sending the link keeps it.
  assert.equal((await boss(`/admin/posts/${eventId}`, { ...event, published: true })).status, 200);
  assert.equal((await find()).google_form_url, 'https://forms.gle/abc123');
  assert.equal((await fetch(origin + url)).status, 200);
  assert.equal((await boss(`/admin/posts/${eventId}`, { ...event, published: true, googleFormUrl: '' })).status, 200);
  assert.equal((await find()).google_form_url, null);
  assert.equal((await boss(`/admin/photo/post/${eventId}/remove`, {})).status, 200);
  assert.equal((await fetch(origin + url)).status, 404);
});
