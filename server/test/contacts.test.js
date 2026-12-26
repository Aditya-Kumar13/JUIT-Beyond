import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/db/crypto.js';
import { readSheet, runImport } from '../src/db/importer.js';

test('imported contacts reach admins only', async () => {
  const tag = `c${Date.now()}`, server = app.listen(0), base = `http://localhost:${server.address().port}/api/v1`;
  const file = async (rows) => { const w = new ExcelJS.Workbook(), s = w.addWorksheet('a'); rows.forEach((r) => s.addRow(r)); return Buffer.from(await w.xlsx.writeBuffer()); };
  const run = async (rows, mode) => { const db = await pool.connect(); try { await db.query('BEGIN'); const out = await runImport(db, await readSheet(await file(rows)), { mode, apply: true }); await db.query('COMMIT'); return out; } finally { db.release(); } };
  try {
    const head = ['Name of Student', 'Pass Out Year', 'Father Mobile', 'Personal Email', 'Student Mobile No.'];
    await run([['Name of Student', 'Pass Out Year'], [`${tag} Person`, 2012]], 'insert');
    await run([head, [`${tag} Person`, 2012, '9000000000', `${tag}@x.test`, '+91 98765-43210']], 'update');
    for (const role of ['admin', 'super_admin']) {
      const email = `${role}-${tag}@x.test`;
      await pool.query('INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,$1)', [email, hashPassword('test-password-123')]);
      await pool.query('INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name=$2', [email, role]);
      const login = await fetch(`${base}/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ email, password: 'test-password-123' }) });
      const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
      for (const q of [`${tag}@x`, '9876543210']) {
        const found = (await (await fetch(`${base}/admin/records?q=${encodeURIComponent(q)}`, { headers })).json()).data.find((r) => r.full_name === `${tag} Person`);
        assert.equal(found?.email, `${tag}@x.test`, `${role} ${q}`);
        assert.equal(found.phone, '+91 98765-43210');
      }
    }
    await pool.query("UPDATE alumni SET status='published',public_profile_consent=TRUE WHERE full_name=$1", [`${tag} Person`]);
    const open = await (await fetch(`${base}/public/alumni?q=${tag}`)).text();
    assert.ok(open.includes(tag + ' Person') && !open.includes('@x.test') && !open.includes('98765'));
    assert.equal((await fetch(`${base}/admin/records`)).status, 401);
  } finally { server.close(); }
});
