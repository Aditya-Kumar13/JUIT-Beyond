// Compares a restored database with the original and proves contacts still decrypt with the saved key.
// DATABASE_URL=<restored> ORIGINAL_URL=<source> CONTACT_ENCRYPTION_KEY=... node scripts/check-restore.mjs
import { createRequire } from 'node:module';
const pg = createRequire(new URL('../server/package.json', import.meta.url))('pg');
const { decrypt } = await import('../server/src/db/crypto.js');
const a = new pg.Pool({ connectionString: process.env.ORIGINAL_URL }), b = new pg.Pool({ connectionString: process.env.DATABASE_URL });
let bad = 0;
const tables = (await a.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")).rows.map((r) => r.tablename);
for (const t of tables) {
  const sum = `SELECT count(*)::int n, md5(coalesce(string_agg(x::text, '' ORDER BY x::text), '')) h FROM ${t} x`;
  const [x, y] = [(await a.query(sum)).rows[0], (await b.query(sum)).rows[0]];
  if (x.h !== y.h) { bad++; console.log('DIFFERENT', t, x.n, y.n); }
}
const rows = (await b.query('SELECT email_ciphertext FROM alumni_contacts WHERE email_ciphertext IS NOT NULL')).rows;
for (const r of rows) decrypt(r.email_ciphertext);
console.log(`${tables.length} tables compared, ${bad} different, ${rows.length} contacts decrypted`);
await a.end(); await b.end(); process.exit(bad ? 1 : 0);
