// Runs every check in the project: node scripts/test-all.mjs
// Needs TEST_DATABASE_URL pointing at a DISPOSABLE PostgreSQL database whose name contains "test". It is ERASED.
// Once beforehand: npm ci && npx playwright install chromium
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), url = process.env.TEST_DATABASE_URL || '';
if (!/test/i.test(url.split('?')[0].split('/').pop())) { console.error('Set TEST_DATABASE_URL to a throwaway database with "test" in its name, for example postgres://user:password@localhost:5432/juit_test'); process.exit(1); }
const env = { ...process.env, DATABASE_URL: url, DB_SSL: process.env.TEST_DB_SSL || 'false', NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173', SESSION_SECRET: randomBytes(32).toString('hex'), CONTACT_ENCRYPTION_KEY: randomBytes(32).toString('hex'), SMTP_URL: '' };
const pg = createRequire(new URL('../server/package.json', import.meta.url))('pg');
const results = [];
const run = (name, command) => { console.log(`\n=== ${name} ===`); const ok = spawnSync(command, { cwd: root, env, shell: true, stdio: 'inherit' }).status === 0; results.push([name, ok]); return ok; };
async function fresh(name) {
  const db = new pg.Client({ connectionString: url }); await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); await db.end();
  return run(name, 'npm run db:migrate');
}
await fresh('Database migrations');
run('Server tests', 'npm test -w server');
run('Frontend production build', 'npm run build');
run('Frontend unit tests', 'npm test -w client');
await fresh('Reset database');
run('End-to-end journeys', 'node scripts/e2e.mjs');

const vite = spawn(process.execPath, [createRequire(new URL('../client/package.json', import.meta.url)).resolve('vite/package.json').replace('package.json', 'bin/vite.js'), '--port', '5173', '--strictPort'], { cwd: `${root}/client`, env, stdio: 'ignore' });
let up = false;
for (let i = 0; i < 60 && !up; i++) { await new Promise((r) => setTimeout(r, 500)); up = await fetch('http://localhost:5173').then(() => true, () => false); }
if (up) run('Browser tests', 'npm run test:ui -w client'); else results.push(['Browser tests (dev server did not start on port 5173)', false]);
vite.kill();

console.log('\n=== Summary ===');
for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
