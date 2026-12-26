// Puts back the values an import changed. Usage: npm run import:undo -w server -- <job id> [--commit]
// Without --commit it only reports. Records the import ADDED are not removed: archive those from the admin screen.
// Records edited after the import are left alone and listed.
import { pool } from './pool.js';
import { decrypt } from './crypto.js';

const [id, flag] = process.argv.slice(2);
if (!/^\d+$/.test(id || '')) { console.error('Give the import job number (see Import history).'); process.exit(1); }
const db = await pool.connect();
try {
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(70011)');
  const job = (await db.query('SELECT completed_at FROM import_jobs WHERE id=$1', [id])).rows[0];
  const { rows } = await db.query('SELECT alumni_id,before FROM import_changes WHERE job_id=$1 ORDER BY id DESC', [id]);
  let restored = 0;
  for (const change of rows) {
    const old = JSON.parse(decrypt(change.before));
    const now = (await db.query('SELECT a.updated_at, c.updated_at AS contact_updated FROM alumni a LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE a.id=$1 FOR UPDATE OF a', [change.alumni_id])).rows[0];
    if (!now || [now.updated_at, now.contact_updated].some((t) => t && t > job.completed_at)) { console.log(`Skipped ${change.alumni_id}: changed or removed after the import.`); continue; }
    const a = old.alumni;
    await db.query('UPDATE alumni SET city=$2,country=$3,designation=$4,company=$5,higher_education=$6,linkedin_url=$7,industry=$8,department_id=$9,juit_degree_level=coalesce($10,juit_degree_level),updated_at=now() WHERE id=$1',
      [change.alumni_id, a.city, a.country, a.designation, a.company, a.higher_education, a.linkedin_url, a.industry, a.department_id, a.juit_degree_level ?? null]);
    const bytes = (v) => (v == null ? null : Buffer.from(v.data ?? v));
    if (old.had_contact) await db.query('UPDATE alumni_contacts SET email_ciphertext=$2,email_lookup_hash=$3,phone_ciphertext=$4,phone_lookup_hash=$5,student_record=$6,reg_hash=$7,updated_at=now() WHERE alumni_id=$1',
      [change.alumni_id, bytes(old.email_ciphertext), old.email_lookup_hash, bytes(old.phone_ciphertext), old.phone_lookup_hash, bytes(old.student_record), old.reg_hash]);
    else await db.query('DELETE FROM alumni_contacts WHERE alumni_id=$1', [change.alumni_id]);
    restored++;
  }
  await db.query(flag === '--commit' ? 'COMMIT' : 'ROLLBACK');
  console.log(`${restored} of ${rows.length} records ${flag === '--commit' ? 'restored' : 'would be restored (add --commit to do it)'}.`);
} catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); await pool.end(); }
