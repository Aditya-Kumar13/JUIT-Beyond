import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { importFile } from '../src/db/importer.js';
import { hashPassword } from '../src/db/crypto.js';

test.after(() => pool.end());
test('JUIT degree level: import, filter and analytics', async (t) => {
  const server = app.listen(0); t.after(() => server.close());
  const base = `http://localhost:${server.address().port}/api/v1`, tag = `Deg${Date.now()}`;
  const head = 'Name of Student,Pass Out Year,Email,City,Country,Designation,Company,LinkedIn,Higher Education,Source,Status,Branch,MOB,Juit degree level';
  const row = (name, degree) => `${tag} ${name},2019,,,,,,,MTech elsewhere,,,,,${degree}`;
  const run = (rows, mode) => importFile(Buffer.from([head, ...rows].join('\n')), { commit: true, mode });
  const first = await run([row('One', 'b.tech'), row('Two', 'MTech'), row('Three', ''), row('Four', 'BSc')]);
  assert.equal(first.added, 3); assert.match(first.skipped.join(), /invalid JUIT degree level "BSc"/);
  const stored = async () => (await pool.query('SELECT juit_degree_level AS d FROM alumni WHERE full_name LIKE $1 ORDER BY full_name', [`${tag}%`])).rows.map((r) => r.d);
  assert.deepEqual(await stored(), ['BTech', 'Needs Review', 'MTech']); // One, Three, Two
  await run([row('One', ''), row('Three', 'PhD')], 'update');
  assert.deepEqual(await stored(), ['BTech', 'PhD', 'MTech'], 'blank keeps the value, a new value updates it');
  await pool.query(`UPDATE alumni SET status='published', public_profile_consent=true WHERE full_name LIKE $1`, [`${tag}%`]);
  for (const d of ['BTech', 'MTech', 'PhD']) {
    const { data } = await (await fetch(`${base}/public/alumni?degree=${d}&q=${tag}&batch=2019`)).json();
    assert.deepEqual(data.map((a) => a.juit_degree_level), [d]);
  }
  assert.equal((await (await fetch(`${base}/public/alumni?q=${tag}`)).json()).data.length, 3);
  for (const role of ['admin', 'super_admin']) {
    const email = `${tag}${role}@example.com`.toLowerCase(), headers = { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json' };
    await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'T')`, [email, hashPassword('test-password-123')]);
    await pool.query('INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name=$2', [email, role]);
    const login = await fetch(`${base}/admin/login`, { method: 'POST', headers, body: JSON.stringify({ email, password: 'test-password-123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const stats = await (await fetch(`${base}/admin/analytics?degree=PhD`, { headers: { cookie } })).json();
    assert.deepEqual(stats['By degree'].map((r) => r.label), ['PhD'], role);
    assert.equal((await fetch(`${base}/admin/analytics?degree=x`, { headers: { cookie } })).status, 422);
  }
});
