// Read-only count of stored contacts. Run with the live DATABASE_URL and CONTACT_ENCRYPTION_KEY:
// node scripts/check-contacts.mjs
import { createRequire } from 'node:module';
const pg = createRequire(new URL('../server/package.json', import.meta.url))('pg');
const { decrypt } = await import('../server/src/db/crypto.js');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
const { rows } = await db.query("SELECT c.email_ciphertext e, c.phone_ciphertext p FROM alumni a LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE a.status<>'archived'");
let email = 0, phone = 0, unreadable = 0;
for (const r of rows) for (const [k, b] of [['e', r.e], ['p', r.p]]) if (b) { try { decrypt(b); k === 'e' ? email++ : phone++; } catch { unreadable++; } }
console.log({ records: rows.length, withEmail: email, withPhone: phone, unreadable });
await db.end();
