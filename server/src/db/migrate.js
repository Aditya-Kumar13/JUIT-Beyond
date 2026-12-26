import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { pool } from './pool.js';
const dir = new URL('../../migrations/', import.meta.url);
export async function migrate() {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY)');
  for (const name of (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if ((await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name])).rowCount) continue;
    await pool.query(await fs.readFile(new URL(name, dir), 'utf8'));
    await pool.query('INSERT INTO schema_migrations VALUES($1)', [name]);
    console.log(`Applied ${name}`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await migrate().finally(() => pool.end());
