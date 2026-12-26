// End-to-end checks. Needs a freshly migrated DISPOSABLE database: DATABASE_URL=... node scripts/e2e.mjs
import net from 'node:net'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const { randomBytes } = await import('node:crypto'); process.env.SESSION_SECRET = randomBytes(32).toString('hex'); process.env.CONTACT_ENCRYPTION_KEY = process.env.E2E_CONTACT_KEY || randomBytes(32).toString('hex');
const PORT = 5099, BASE = `http://localhost:${PORT}`, mails = [];
process.env.CLIENT_URL = BASE;
const req = createRequire(new URL('../server/package.json', import.meta.url)), ExcelJS = req('exceljs'), pg = req('pg');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL }), q = async (s, v) => (await db.query(s, v)).rows;
const { hashPassword } = await import('../server/src/db/crypto.js');
const smtp = net.createServer((s) => { let data = false, buf = '', to = ''; s.write('220 x\r\n'); s.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf(data ? '\r\n.\r\n' : '\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + (data ? 5 : 2)); if (data) { mails.push({ to, text: l.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) }); data = false; s.write('250 ok\r\n'); } else if (/^DATA/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) s.end('221 bye\r\n'); else { if (/^RCPT/i.test(l)) to = /<(.*)>/.exec(l)[1]; s.write('250 ok\r\n'); } } }); }).listen(2599);
const log = []; const server = spawn('node', ['server/src/server.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT, NODE_ENV: process.env.E2E_NODE_ENV || 'production', COOKIE_SECURE: 'true', SMTP_URL: 'smtp://localhost:2599', MAIL_FROM: 'no-reply@juit.test' } });
server.stdout.on('data', (d) => log.push(String(d))); server.stderr.on('data', (d) => log.push(String(d)));
const sleep = (n) => new Promise((r) => setTimeout(r, n));
for (let i = 0; i < 100; i++) { try { await fetch(BASE + '/api/v1/health'); break; } catch { await sleep(200); } }
let pass = 0; const fails = [];
const ok = (cond, name, extra = '') => { if (cond) pass++; else fails.push(`${name} ${extra}`); };
let ip = 0;
async function call(path, { body, cookie, raw, method } = {}) {
  const r = await fetch(`${BASE}/api/v1${path}`, { method: method || (body !== undefined || raw ? 'POST' : 'GET'), headers: { 'x-requested-with': 'fetch', 'x-forwarded-for': `10.${(++ip >> 8) % 250}.${ip % 250}.1`, 'content-type': raw ? 'application/octet-stream' : 'application/json', cookie: cookie || '' }, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await r.text(); let json = {}; try { json = JSON.parse(text); } catch {}
  return { s: r.status, j: json, text, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const mail = async (to, re) => { for (let i = 0; i < 40; i++) { const m = [...mails].reverse().find((x) => x.to === to && re.test(x.text)); if (m) return m.text; await sleep(100); } return ''; };
const token = async (to, path) => (await mail(to, new RegExp(path))).match(new RegExp(`${path}#([\\w.-]+)`))?.[1];
const PW = 'e2e-password-123456';
async function admin(email, roleName) {
  const [u] = await q(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,$1) RETURNING id`, [email, hashPassword(PW)]);
  await q('INSERT INTO admin_roles SELECT $1,id FROM roles WHERE name=$2', [u.id, roleName]);
  return { id: u.id, email, cookie: (await call('/admin/login', { body: { email, password: PW } })).cookie };
}
const Z = '00000000-0000-4000-8000-000000000000';
const su = await admin('super@juit.test', 'super_admin');
ok(su.cookie, 'super admin login');

// Registration, verification, approval, rejection
const person = { fullName: 'Asha Verma', email: 'asha@x.test', graduationYear: 2012, city: 'Shimla', country: 'India', designation: 'Engineer', company: 'Acme', higherEducation: 'MS, IIT Delhi', linkedinUrl: 'https://linkedin.com/in/asha', publicProfileConsent: true };
ok((await call('/public/submissions', { body: person })).s === 201, 'register');
ok((await call('/public/submissions', { body: { ...person, email: 'bad' } })).s === 422, 'register rejects bad email');
let [sub] = await q('SELECT id FROM alumni_submissions');
ok((await call(`/admin/submissions/${sub.id}/approve`, { cookie: su.cookie, body: {} })).s === 409, 'unverified cannot be approved');
const vt = await token('asha@x.test', 'verify-email');
ok(vt, 'verification email delivered');
ok((await call('/public/verify', { body: { token: vt + '0' } })).s === 422, 'tampered verify token refused');
ok((await call('/public/verify', { body: { token: vt } })).s === 200, 'verify email');
ok((await call(`/admin/submissions/${sub.id}/approve`, { cookie: su.cookie, body: {} })).s === 200, 'approve');
ok((await call(`/admin/submissions/${sub.id}/approve`, { cookie: su.cookie, body: {} })).s === 409, 'double approve refused');
let list = await call('/public/alumni?q=Asha'); const asha = list.j.data?.[0];
ok(asha && !/asha@x\.test/.test(list.text), 'approved profile public, no email');
ok(asha && asha.full_name === 'Asha Verma' && asha.graduation_year === 2012 && asha.city === 'Shimla' && asha.country === 'India' && asha.designation === 'Engineer' && asha.company === 'Acme' && asha.higher_education === 'MS, IIT Delhi' && asha.linkedin_url === 'https://linkedin.com/in/asha', 'all listed fields are public after approval', JSON.stringify(asha));
const submit = async (p, path = '/public/submissions') => { mails.length = 0; await call(path, { body: p }); const t = await token(p.email, 'verify-email'); await call('/public/verify', { body: { token: t } }); return (await q(`SELECT id FROM alumni_submissions WHERE status='pending' ORDER BY created_at DESC LIMIT 1`))[0]?.id; };
let id = await submit({ ...person, fullName: 'Ravi Nair', email: 'ravi@x.test' });
ok((await call(`/admin/submissions/${id}/reject`, { cookie: su.cookie, body: {} })).s === 422, 'reject needs reason');
ok((await call(`/admin/submissions/${id}/reject`, { cookie: su.cookie, body: { reason: 'Batch not found' } })).s === 200, 'reject');
ok(await mail('ravi@x.test', /Batch not found/), 'rejection email has reason');
ok((await call('/public/alumni?q=Ravi')).j.data?.length === 0, 'rejected not public');
ok((await q(`SELECT 1 FROM audit_logs WHERE action='reject' AND metadata->>'reason'='Batch not found'`)).length === 1, 'reason audited');

// Profile updates
const upd = { ...person, designation: 'Director', company: '', timeline: [{ kind: 'experience', title: 'Lead', organisation: 'Acme', start_year: 2015, end_year: null }] };
id = await submit(upd, '/public/profile-updates');
ok((await call(`/admin/submissions/${id}/approve`, { cookie: su.cookie, body: {} })).s === 200, 'approve update');
let p = (await call(`/public/alumni?slug=${asha?.slug}`)).j.data?.[0];
ok(p?.designation === 'Director' && p.company === 'Acme' && p.details.length === 1, 'update applied, blanks kept');
id = await submit({ ...upd, designation: 'Intern', timeline: [] }, '/public/profile-updates');
ok((await call(`/admin/submissions/${id}/reject`, { cookie: su.cookie, body: { reason: 'Looks wrong' } })).s === 200, 'reject update');
ok((await call(`/public/alumni?slug=${asha?.slug}`)).j.data?.[0].designation === 'Director', 'rejected update not applied');
const n = (await q('SELECT count(*)::int n FROM alumni_submissions'))[0].n;
ok((await call('/public/profile-updates', { body: { ...upd, email: 'nobody@x.test' } })).s === 202 && (await q('SELECT count(*)::int n FROM alumni_submissions'))[0].n === n, 'unknown email: same reply, nothing stored');

// Roles and permission matrix
const real = asha?.id;
const record = { full_name: 'Asha Verma', graduation_year: 2012, city: 'Shimla', country: 'India', industry: '', designation: 'Director', company: 'Acme', higher_education: '', linkedin_url: '', department_id: '', status: 'published', consent: true };
const story = (kind) => ({ kind, title: 'Matrix post', body: 'x', eventDate: kind === 'event' ? '2030-01-01' : '', published: false });
const contactAny = ['contacts.email.read', 'contacts.phone.read', 'alumni.contact.read', 'alumni.contact.update'];
const E = [[`/submissions/${Z}/approve`, ['submissions.review'], { body: {} }], [`/alumni/${Z}/publish`, [], { body: {} }], [`/alumni/${real}/contact`, ['contacts.email.read']],
  ['/records', ['alumni.read']], ['/records', ['alumni.create'], { body: {} }], [`/records/${Z}/details`, ['alumni.read']], [`/records/${Z}/details`, ['alumni.update'], { body: {} }], ['/records/duplicates', ['alumni.read']], ['/records/merge', ['alumni.merge'], { body: {} }],
  [`/records/${Z}/archive`, ['alumni.archive'], { body: {} }], [`/records/${Z}/restore`, ['alumni.archive'], { body: {} }], [`/records/${Z}/delete`, ['alumni.delete'], { body: {} }], [`/records/${real}`, ['alumni.update'], { body: record }],
  ['/analytics', ['alumni.read']], ['/departments', ['alumni.update'], { body: { name: '' } }], [`/contact/${real}`, contactAny], [`/contact/${real}`, ['alumni.contact.update'], { body: { email: 'bad' } }],
  ['/transfer/history', ['alumni.import']], ['/transfer/preview', ['alumni.import'], { method: 'POST' }], ['/transfer/export', ['alumni.export']],
  ['/posts', ['stories.manage'], { body: story('story') }], ['/posts', ['events.manage'], { body: story('event') }], [`/signups/${Z}`, ['events.manage']],
  ['/super/team', []], ['/super/audit', []], ['/super/system', []], ['/super/settings', [], { body: {} }], ['/super/users', [], { body: {} }], ['/super/roles', [], { body: {} }], [`/super/users/${Z}/password`, [], { body: {} }]];
for (const [path, , o] of E) ok((await call('/admin' + path, o)).s === 401, `anonymous gets 401 ${path}`);
const codes = (await q('SELECT code FROM permissions ORDER BY code')).map((r) => r.code);
for (const [i, code] of [...codes, null].entries()) {
  await call('/admin/super/roles', { cookie: su.cookie, body: { name: `only-${i}` } });
  const [role] = await q('SELECT id FROM roles WHERE name=$1', [`only-${i}`]);
  await call(`/admin/super/roles/${role.id}`, { cookie: su.cookie, body: { codes: code ? [code] : [] } });
  const a = await admin(`only${i}@juit.test`, `only-${i}`);
  for (const [path, need, o] of E) { const r = await call('/admin' + path, { ...o, cookie: a.cookie }); ok((r.s !== 403 && r.s !== 401) === need.includes(code), `role[${code}] ${o?.body !== undefined || o?.method ? 'POST' : 'GET'} ${path}`, `got ${r.s}`); }
  const ov = (await call('/admin/overview', { cookie: a.cookie })).j;
  if (code !== 'alumni.read') ok(ov.drafts?.length === 0, `role[${code}] sees no drafts`);
}
const offered = (await call('/admin/super/team', { cookie: su.cookie })).j.permissions.map((x) => x.code);
for (const c of ['admins.manage', 'roles.manage', 'settings.manage', 'audit.read']) ok(!offered.includes(c), `editor offers a permission that does nothing: ${c}`);
const builtin = await admin('plain@juit.test', 'admin');
ok((await call(`/admin/contact/${real}`, { cookie: builtin.cookie })).s === 200, 'built-in admin can read contacts');

// Super Admin protection
const act = (by, target, body) => call(`/admin/super/users/${target}`, { cookie: by.cookie, body });
ok((await act(su, su.id, { active: false })).s === 409 && (await act(su, su.id.toUpperCase(), { active: false })).s === 409, 'cannot deactivate self');
const [sr] = await q(`SELECT id FROM roles WHERE name='super_admin'`), [ar] = await q(`SELECT id FROM roles WHERE name='admin'`);
ok((await call(`/admin/super/roles/${sr.id}`, { cookie: su.cookie, body: { codes: [] } })).s === 409, 'super role locked');
const su2 = await admin('super2@juit.test', 'super_admin');
const [x, y] = await Promise.all([act(su, su2.id, { roleId: ar.id }), act(su2, su.id, { roleId: ar.id })]);
ok((await q(`SELECT count(*)::int n FROM admin_users u JOIN admin_roles a ON a.admin_id=u.id WHERE a.role_id=$1 AND u.is_active`, [sr.id]))[0].n >= 1, 'two supers demoting each other leaves one', `${x.s} ${y.s}`);
await q('DELETE FROM admin_roles WHERE admin_id=$1', [su.id]); await q('INSERT INTO admin_roles VALUES($1,$2)', [su.id, sr.id]);

// Sessions and passwords
const s1 = await admin('signout@juit.test', 'admin'); await sleep(5);
const s2 = (await call('/admin/login', { body: { email: s1.email, password: PW } })).cookie;
ok((await call('/admin/logout', { cookie: s1.cookie, body: {} })).s === 200, 'sign out');
ok((await call('/admin/me', { cookie: s1.cookie })).s === 401, 'copied cookie is dead after sign-out');
ok((await call('/admin/me', { cookie: s2 })).s === 200, 'other sign-ins stay active');
let v = await admin('victim@juit.test', 'admin');
await call('/public/forgot', { body: { email: v.email } });
const rt = await token(v.email, 'reset-password');
ok(rt, 'reset email delivered');
ok((await call('/public/reset', { body: { token: rt, password: 'brand-new-password-1' } })).s === 200, 'reset password');
ok((await call('/admin/me', { cookie: v.cookie })).s === 401, 'reset ends old session');
ok((await call('/public/reset', { body: { token: rt, password: 'brand-new-password-2' } })).s === 422, 'reset link single use');
ok((await call('/admin/login', { body: { email: v.email, password: PW } })).s === 401, 'old password refused');
let c = (await call('/admin/login', { body: { email: v.email, password: 'brand-new-password-1' } })).cookie;
const changed = await call('/admin/password', { cookie: c, body: { current: 'brand-new-password-1', next: 'brand-new-password-3' } });
ok(changed.s === 200 && (await call('/admin/me', { cookie: c })).s === 401, 'password change ends other sessions');
await act(su, v.id, { active: false });
ok((await call('/admin/me', { cookie: changed.cookie })).s === 401, 'deactivation ends session');
await act(su, v.id, { active: true });
ok((await call('/admin/login', { body: { email: v.email, password: 'brand-new-password-3' } })).s === 200, 'reactivation allows login');

// Excel import, export, duplicates
const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('a');
sheet.addRow(['Name of Student', 'Pass Out Year', 'Email', 'MOB', 'City', 'Country', 'Company']);
sheet.addRow(['Imran Khan', 2010, 'imran@x.test', '+91 9876543210', 'Pune', 'India', '=HYPERLINK("http://evil")']);
sheet.addRow(['Meera Iyer', 2011, 'meera@x.test', '9812345678', 'Chennai', 'India', 'Zeta']);
sheet.addRow(['', 2011, '', '', '', '', '']);
sheet.addRow(['No Year', '', '', '', '', '', '']);
const file = Buffer.from(await book.xlsx.writeBuffer());
let pv = await call('/admin/transfer/preview?name=a.xlsx', { cookie: su.cookie, raw: file });
ok(pv.s === 200 && pv.j.counts.new === 2, 'xlsx preview', JSON.stringify(pv.j.counts));
ok((await call(`/admin/transfer/jobs/${pv.j.jobId}/confirm`, { cookie: su.cookie, raw: Buffer.from('other') })).s === 409, 'confirm refuses a different file');
ok((await call(`/admin/transfer/jobs/${pv.j.jobId}/confirm`, { cookie: su.cookie, raw: file })).s === 202, 'confirm import');
let job; for (let i = 0; i < 50; i++) { job = (await call(`/admin/transfer/jobs/${pv.j.jobId}`, { cookie: su.cookie })).j; if (job.status !== 'running') break; await sleep(100); }
ok(job.status === 'completed' && job.added === 2, 'import completed', JSON.stringify(job));
ok((await call('/public/alumni?q=Imran')).j.data?.length === 0, 'imported records are private drafts');
const csv = await call('/admin/transfer/export', { cookie: su.cookie });
ok(/imran@x\.test/.test(csv.text) && /9876543210/.test(csv.text), 'export includes contacts for super');
ok(!/"=HYPERLINK/.test(csv.text), 'export neutralises formulas');
pv = await call('/admin/transfer/preview?name=e.csv', { cookie: su.cookie, raw: Buffer.from(csv.text) });
ok(pv.j.counts?.new === 0 && pv.j.counts?.invalid === 0, 're-importing the export creates nothing new', JSON.stringify(pv.j.counts));
ok(!pv.j.rows?.some((r) => String(r.phone).startsWith("'") || r.warnings.some((w) => /phone|mob/i.test(w))), 'phone numbers survive the round trip', JSON.stringify(pv.j.rows?.filter((r) => r.warnings.length).map((r) => [r.phone, r.warnings])));
const [exp] = await q(`SELECT id FROM roles WHERE name=$1`, [`only-${codes.indexOf('alumni.export')}`]);
const exporter = await admin('exporter@juit.test', `only-${codes.indexOf('alumni.export')}`);
ok(exp && !/@x\.test|9876543210/.test((await call('/admin/transfer/export', { cookie: exporter.cookie })).text), 'export without contact permission has no contacts');
await q("INSERT INTO alumni(slug,full_name,graduation_year) VALUES('dup-1','Dup Person',2009),('dup-2','dup person',2009)");
let dup = (await call('/admin/records/duplicates', { cookie: su.cookie })).j.data.find((d) => /dup/i.test(d.a.full_name));
ok(dup?.reasons.includes('same name and batch'), 'duplicate detected');
ok(dup && (await call('/admin/records/merge', { cookie: su.cookie, body: { keepId: dup.a.id, mergeId: dup.b.id } })).s === 200, 'merge duplicates');
ok(!(await call('/admin/records/duplicates', { cookie: su.cookie })).j.data.some((d) => /dup/i.test(d.a.full_name)), 'merged pair gone');

// Maps
const places = [['Mumbai', 'India'], ['Bombay', 'India'], ['Bengaluru', 'India'], ['Bangalore', 'India'], ['Gurugram', 'India'], ['Shimla', 'India'], ['Solan', 'India'], ['Waknaghat', 'India'], ['New Delhi', 'India'], ['Kolkata', 'India'], ['Bolpur', 'India'], ['Guwahati', 'India'], ['Srinagar', 'India'], ['Panaji', 'India'], ['Port Blair', 'India'], ['Leh', 'India'], ['London', 'UK'], ['New York', 'USA'], ['San Francisco', 'United States'], ['Dubai', 'UAE'], ['Singapore', 'Singapore'], ['Toronto', 'Canada'], ['Sydney', 'Australia'], ['Berlin', 'Germany'], ['Tokyo', 'Japan'], ['Nowhere', 'Atlantis']];
const { resolve } = await import('../server/src/db/geo.js');
const unresolved = places.filter(([c, k]) => { const r = resolve(c, k); return k !== 'Atlantis' && !(r.country && r.city); });
ok(!unresolved.length, 'places resolve to a city', JSON.stringify(unresolved));
for (const [i, [city, country]] of places.entries()) await q("INSERT INTO alumni(slug,full_name,graduation_year,city,country,status,public_profile_consent) VALUES($1,$1,2005,$2,$3,'published',TRUE)", [`map-${i}`, city, country]);
const world = (await call('/public/maps/world?batch=2005')).j, ind = (await call('/public/maps/india?batch=2005')).j;
ok(world.total === places.length && world.unresolved === 1, 'world totals', `${world.total}/${world.unresolved}`);
ok(ind.total === 16, 'india total', `${ind.total}`);
ok((await call('/public/map-alumni?type=country&code=AU')).j.total === 1 && (await call('/public/map-alumni?type=country&code=CA')).j.total === 1, 'map lists people by country');

// Production configuration is refused when unsafe
const { spawnSync } = await import('node:child_process');
for (const [name, bad] of [['placeholder secret', { SESSION_SECRET: 'replace-with-a-long-random-secret-at-least-32-chars' }], ['zero key', { CONTACT_ENCRYPTION_KEY: '0'.repeat(64) }], ['insecure cookie', { COOKIE_SECURE: 'false' }]]) ok(spawnSync('node', ['-e', "import('./server/src/config/env.js')"], { env: { ...process.env, NODE_ENV: 'production', COOKIE_SECURE: 'true', ...bad } }).status !== 0, `production refuses ${name}`);

// Public data never carries contacts
for (const path of ['/public/alumni?limit=48', '/public/map-alumni?type=country&code=IN', '/public/posts', '/public/stats', '/public/batches']) ok(!/@x\.test|9876543210|ciphertext|email_lookup/.test((await call(path)).text), `no private data in ${path}`);

fs.writeFileSync('/tmp/server.log', log.join(''));
console.log(`PASS ${pass}  FAIL ${fails.length}`); for (const f of fails) console.log('  ✗ ' + f);
server.kill('SIGTERM'); smtp.close(); await db.end(); process.exit(fails.length ? 1 : 0);
