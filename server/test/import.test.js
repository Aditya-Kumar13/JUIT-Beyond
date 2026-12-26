// Imports real XLSX and CSV files through the API. Needs a disposable, migrated database.
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/db/crypto.js';

test('import preview, confirm, update, report, and export permissions', async (t) => {
  const server = app.listen(0), base = `http://localhost:${server.address().port}/api/v1/admin`;
  t.after(async () => { server.close(); await pool.end(); });
  const tag = `imp${Date.now()}`, digits = String(Date.now()).slice(-10), phoneText = `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  const session = async (permissions) => {
    const email = `${tag}${Math.random().toString(36).slice(2)}@example.com`;
    const user = (await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'I') RETURNING id`, [email, hashPassword('test-password-123')])).rows[0].id;
    if (permissions === 'super') await pool.query(`INSERT INTO admin_roles SELECT $1,id FROM roles WHERE name='super_admin'`, [user]);
    else {
      const role = (await pool.query('INSERT INTO roles(name) VALUES($1) RETURNING id', [email])).rows[0].id;
      await pool.query(`INSERT INTO role_permissions SELECT $1,id FROM permissions WHERE code=ANY($2)`, [role, permissions]);
      await pool.query('INSERT INTO admin_roles VALUES($1,$2)', [user, role]);
    }
    const login = await fetch(`${base}/login`, { method: 'POST', headers: { 'X-Requested-With': 'fetch', 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-password-123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    return (path, body, type = 'application/json') => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'X-Requested-With': 'fetch', 'Content-Type': type, cookie }, body: body && (type === 'application/json' ? JSON.stringify(body) : body) });
  };
  const admin = await session('super');
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Alumni');
  sheet.addRow(['Name of Student', 'Pass Out Year', 'Email', 'MOB', 'City', 'Company', 'Linkedin']);
  sheet.addRow([`Alice ${tag}`, 2015, `a.${tag}@example.com`, phoneText, 'Delhi', 'Acme', 'www.linkedin.com/in/alice']);
  sheet.addRow([`Bob ${tag}`, 2016, 'not-an-email', '12', 'Pune', 'Beta', '']);
  sheet.addRow(['', 2016, '', '', '', '', '']);
  sheet.addRow([`Carol ${tag}`, 'no year', '', '', '', '', '']);
  sheet.addRow([`Alice Again ${tag}`, 2015, `a.${tag}@example.com`, '', '', '', '']);
  sheet.addRow([`Dina ${tag}`, 2017, '', '', 'Goa', '', '']);
  const xlsx = Buffer.from(await book.xlsx.writeBuffer());
  await pool.query(`INSERT INTO alumni(slug,full_name,graduation_year) VALUES($1,$2,2017)`, [`dina-${tag}`, `Dina ${tag}`]);
  const octet = 'application/octet-stream';

  // Preview writes nothing, names every problem, and creates a job tied to this exact file.
  const pv = await (await admin('/transfer/preview?name=alumni.xlsx', xlsx, octet)).json();
  assert.deepEqual([pv.counts.total, pv.counts.new, pv.counts.invalid, pv.counts.review], [6, 2, 3, 1]);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM alumni WHERE full_name LIKE $1`, [`%${tag}`])).rows[0].n, 1);
  const bob = pv.rows.find((r) => r.name.startsWith('Bob'));
  assert.ok(bob.warnings.some((w) => w.includes('not-an-email')) && bob.warnings.some((w) => w.includes('"12"')), 'invalid email and phone are shown');
  assert.match(pv.rows.find((r) => r.name.startsWith('Alice Again')).notes.join(), /same email as row/);
  assert.equal((await admin('/transfer/preview?map=%7Bbad', xlsx, octet)).status, 422);
  assert.equal((await admin(`/transfer/preview?map=${encodeURIComponent('{"city":99}')}`, xlsx, octet)).status, 422, 'column that does not exist');
  assert.equal((await admin(`/transfer/preview?map=${encodeURIComponent('{"nonsense":1}')}`, xlsx, octet)).status, 422);

  // A different file cannot ride on this preview.
  assert.equal((await admin(`/transfer/jobs/${pv.jobId}/confirm`, Buffer.concat([xlsx, Buffer.from('x')]), octet)).status, 409);
  assert.equal((await admin(`/transfer/jobs/${pv.jobId}/confirm`, xlsx, octet)).status, 202);
  assert.equal((await admin(`/transfer/jobs/${pv.jobId}/confirm`, xlsx, octet)).status, 409, 'single use');
  let job; for (let i = 0; i < 50; i++) { job = await (await admin(`/transfer/jobs/${pv.jobId}`)).json(); if (job.status !== 'running') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual([job.status, job.added, job.updated, job.skipped, job.failed], ['completed', 2, 0, 4, 0]);
  assert.match(await (await admin(`/transfer/jobs/${pv.jobId}/report`)).text(), /"Row","Type","Message"[\s\S]*"skipped"/);
  const hist = (await (await admin('/transfer/history')).json()).data.find((h) => h.id === pv.jobId);
  assert.ok(hist, 'completed imports are listed');
  assert.deepEqual([hist.file_name, hist.status, hist.total_rows, hist.added], ['alumni.xlsx', 'completed', 6, 2]);

  // Update mode with a real CSV: blank cells must not erase anything.
  const csv = Buffer.from(`Name of Student,Pass Out Year,Email,City,Company,Designation\nAlice ${tag},2015,a.${tag}@example.com,,,Lead Engineer\n`);
  const up = await (await admin('/transfer/preview?mode=update&name=update.csv', csv, octet)).json();
  assert.equal(up.counts.update, 1);
  await admin(`/transfer/jobs/${up.jobId}/confirm`, csv, octet);
  for (let i = 0; i < 50; i++) { job = await (await admin(`/transfer/jobs/${up.jobId}`)).json(); if (job.status !== 'running') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(job.updated, 1);
  const alice = (await pool.query(`SELECT city,company,designation,linkedin_url FROM alumni WHERE full_name=$1`, [`Alice ${tag}`])).rows[0];
  assert.deepEqual(alice, { city: 'Delhi', company: 'Acme', designation: 'Lead Engineer', linkedin_url: 'https://www.linkedin.com/in/alice' });

  // A manual match: the review row is updated only if the admin chose that record.
  const dina = (await pool.query('SELECT id FROM alumni WHERE full_name=$1', [`Dina ${tag}`])).rows[0].id;
  const manual = Buffer.from(`Name of Student,Pass Out Year,City\nDina ${tag},2017,Goa\n`);
  const mp = await (await admin('/transfer/preview?name=manual.csv', manual, octet)).json();
  assert.equal(mp.counts.review, 1);
  assert.equal((await admin(`/transfer/jobs/${mp.jobId}/decisions`, { decisions: { 2: { action: 'update', alumniId: dina } } })).status, 200);
  await admin(`/transfer/jobs/${mp.jobId}/confirm`, manual, octet);
  for (let i = 0; i < 50; i++) { job = await (await admin(`/transfer/jobs/${mp.jobId}`)).json(); if (job.status !== 'running') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(job.updated, 1);
  assert.equal((await pool.query('SELECT city FROM alumni WHERE id=$1', [dina])).rows[0].city, 'Goa');

  // Each sensitive export column has its own permission.
  const exportOf = async (permissions) => (await (await (await session(permissions))(`/transfer/export?company=Acme`)).text());
  const none = await exportOf(['alumni.export']), mail = await exportOf(['alumni.export', 'contacts.email.export']), phone = await exportOf(['alumni.export', 'contacts.phone.export']);
  const email = `a.${tag}@example.com`, number = `${digits.slice(0, 5)} ${digits.slice(5)}`;
  assert.ok(none.includes(`Alice ${tag}`) && !none.includes(email) && !none.includes(number));
  assert.ok(mail.includes(email) && !mail.includes(number));
  assert.ok(phone.includes(number) && !phone.includes(email));
  assert.equal((await (await session(['alumni.import']))('/transfer/export')).status, 403);
});
