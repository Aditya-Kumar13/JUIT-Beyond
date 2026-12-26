import express, { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { decrypt } from '../../db/crypto.js';
import { readSheet, runImport, sha256 } from '../../db/importer.js';
import { countPlan } from '../../lib/import-plan.js';
export const transferRouter = Router();
const need = (code) => (req, res, next) => req.can(code) ? next() : res.status(403).json({ message: 'You do not have permission for this.' });
const raw = express.raw({ type: 'application/octet-stream', limit: '5mb' });
const visible = (c, may) => {
  const needs = c.field === 'email' ? may.email : c.field === 'phone' ? may.phone : ['reg', 'roll', 'father', 'admitted', 'course', 'scroll'].includes(c.field) ? may.record : true;
  return needs ? c : { field: c.field, from: c.from ? 'hidden' : '', to: 'hidden' };
};
const uuid = (req, res, next) => /^\d+$/.test(req.params.id) ? next() : res.status(404).json({ message: 'Not found.' });
const fail = (res, e, next) => e.userError ? res.status(422).json({ message: e.message }) : next(e);
const PREVIEW_MINUTES = 60, SHOWN = 2500;
// Rows that need a look come first, so they are never the ones cut off in a very large file.
const ORDER = { review: 0, update: 1, invalid: 2, new: 3, unchanged: 4 };
const parseMap = (text) => { try { const m = JSON.parse(text || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : null; } catch { return null; } };
const ownJob = async (req, res) => {
  const job = (await pool.query('SELECT * FROM import_jobs WHERE id=$1', [req.params.id])).rows[0];
  if (!job || (job.admin_id !== req.adminId && !req.isSuper)) { res.status(404).json({ message: 'Import not found.' }); return null; }
  return job;
};
// Step 1: read and analyse the file without writing anything, and remember exactly which file it was.
transferRouter.post('/preview', need('alumni.import'), raw, async (req, res, next) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(422).json({ message: 'Choose a file first.' });
  try {
    const mode = req.query.mode === 'update' ? 'update' : 'insert', map = parseMap(req.query.map);
    if (mode === 'update' && !req.can('alumni.update')) return res.status(403).json({ message: 'Updating records needs edit permission.' });
    if (!map) return res.status(422).json({ message: 'The column mapping is not valid.' });
    await pool.query("DELETE FROM import_jobs WHERE status='previewed' AND created_at < now() - interval '1 day'");
    const sheet = await readSheet(req.body, map), db = await pool.connect();
    let result; try { result = await runImport(db, sheet, { mode }); } finally { db.release(); }
    const counts = countPlan(result.rows);
    const job = (await pool.query(`INSERT INTO import_jobs(file_name,admin_id,mode,status,file_hash,mapping,total_rows,report) VALUES($1,$2,$3,'previewed',$4,$5,$6,$7) RETURNING id`, [String(req.query.name || 'upload').slice(0, 200), req.adminId, mode, sha256(req.body), sheet.col, sheet.rows.length, JSON.stringify(result.report)])).rows[0];
    const email = req.can('contacts.email.read'), phone = req.can('contacts.phone.read'), names = req.can('alumni.read');
    res.json({ jobId: job.id, headers: sheet.headers, mapping: sheet.col, counts, shown: Math.min(SHOWN, result.rows.length),
      rows: result.rows.toSorted((a, b) => ORDER[a.status] - ORDER[b.status] || a.n - b.n).slice(0, SHOWN).map((a) => ({ n: a.n, name: a.v.name, batch: a.y || '', city: a.v.city, company: a.v.company, status: a.status, notes: a.notes, warnings: a.warnings,
        // Old and new values, with private ones hidden from admins who may not see them.
        changes: a.changes.map((c) => visible(c, { email, phone, record: req.can('alumni.contact.read') })),
        // Contact values are shown only to admins who may see them; invalid ones appear in the warnings.
        email: email ? a.email : a.email ? 'hidden' : '', phone: phone ? a.phone : a.phone ? 'hidden' : '',
        candidates: names ? a.candidates : a.candidates.map(() => ({ id: null, name: 'existing record', batch: '', reasons: [] })) })) });
  } catch (e) { fail(res, e, next); }
});
// Optional: how to treat rows that look like existing records.
transferRouter.post('/jobs/:id/decisions', need('alumni.import'), uuid, async (req, res, next) => {
  try {
    const job = await ownJob(req, res); if (!job) return;
    const p = z.record(z.string().regex(/^\d+$/), z.object({ action: z.enum(['new', 'update', 'skip']), alumniId: z.string().uuid().optional() })).safeParse(req.body?.decisions ?? {});
    if (!p.success) return res.status(422).json({ message: 'Those choices are not valid.' });
    if (job.status !== 'previewed') return res.status(409).json({ message: 'This import has already started.' });
    if (Object.values(p.data).some((d) => d.action === 'update') && !req.can('alumni.update')) return res.status(403).json({ message: 'Updating records needs edit permission.' });
    await pool.query('UPDATE import_jobs SET decisions=$2 WHERE id=$1', [job.id, JSON.stringify(p.data)]); res.json({ ok: true });
  } catch (e) { next(e); }
});
// Step 2: the same file must be sent again. It is accepted only if its hash matches the preview, once, within the hour.
transferRouter.post('/jobs/:id/confirm', need('alumni.import'), uuid, raw, async (req, res, next) => {
  try {
    const job = await ownJob(req, res); if (!job) return;
    if (!Buffer.isBuffer(req.body) || sha256(req.body) !== job.file_hash) return res.status(409).json({ message: 'This is not the file that was previewed. Preview it again.' });
    if (Date.now() - new Date(job.created_at) > PREVIEW_MINUTES * 60000) return res.status(409).json({ message: 'The preview has expired. Preview the file again.' });
    const claimed = await pool.query(`UPDATE import_jobs SET status='running',started_at=now() WHERE id=$1 AND status='previewed' RETURNING id`, [job.id]);
    if (!claimed.rowCount) return res.status(409).json({ message: 'This preview has already been used.' });
    const sheet = await readSheet(req.body, job.mapping);
    res.status(202).json({ jobId: job.id });
    run(job, sheet, req.body, req.adminId).catch((e) => console.error('import failed', e.code || e.name));
  } catch (e) { fail(res, e, next); }
});
// All-or-nothing: the whole import is one transaction, so a crash or a failure leaves the alumni records untouched.
async function run(job, sheet, buffer, adminId) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    if (!(await db.query('SELECT pg_try_advisory_xact_lock(70011) AS ok')).rows[0].ok) throw Object.assign(new Error('Another import is running.'), { userError: true });
    const r = await runImport(db, sheet, { mode: job.mode, decisions: job.decisions, apply: true, jobId: job.id, onProgress: (n) => pool.query('UPDATE import_jobs SET progress_rows=$2 WHERE id=$1', [job.id, n]) });
    await db.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,metadata) VALUES($1,'import','alumni',$2)`, [adminId, { job: job.id, added: r.added, updated: r.updated, unchanged: r.unchanged, review: r.review, skipped: r.skipped.length, failed: r.failed }]);
    await db.query(`UPDATE import_jobs SET status='completed',added=$2,updated=$3,skipped=$4,failed_rows=$5,report=$6,unchanged=$7,review=$8,progress_rows=total_rows,completed_at=now() WHERE id=$1`, [job.id, r.added, r.updated, JSON.stringify(r.skipped), r.failed, JSON.stringify(r.report), r.unchanged, r.review]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    await pool.query(`UPDATE import_jobs SET status='failed',error=$2,completed_at=now() WHERE id=$1`, [job.id, e.userError ? e.message : 'The import failed and was rolled back. No records were changed.']);
  } finally { db.release(); }
}
transferRouter.get('/jobs/:id', need('alumni.import'), uuid, async (req, res, next) => {
  try {
    const j = await ownJob(req, res); if (!j) return;
    res.json({ id: j.id, status: j.status, total: j.total_rows, progress: j.progress_rows, added: j.added, updated: j.updated, unchanged: j.unchanged, review: j.review, skipped: j.skipped.length, failed: j.failed_rows, error: j.error });
  } catch (e) { next(e); }
});
transferRouter.get('/jobs/:id/report', need('alumni.import'), uuid, async (req, res, next) => {
  try {
    const j = await ownJob(req, res); if (!j) return;
    const lines = [['Row', 'Type', 'Message'], ...j.report.map((r) => [r.row, r.level, r.message])];
    res.attachment(`import-${j.id}-report.csv`).type('text/csv').send('\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n'));
  } catch (e) { next(e); }
});
transferRouter.get('/history', need('alumni.import'), (_req, res, next) => pool.query(`SELECT j.id,j.file_name,j.mode,j.status,j.total_rows,j.added,j.updated,jsonb_array_length(j.skipped) AS skipped,j.failed_rows,j.error,j.created_at,j.completed_at,u.email AS admin FROM import_jobs j LEFT JOIN admin_users u ON u.id=j.admin_id WHERE j.status<>'previewed' ORDER BY j.id DESC LIMIT 30`).then((r) => res.json({ data: r.rows })).catch(next));
// Text starting with = + - @ would run as a formula in Excel, so it is prefixed with an apostrophe.
const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
transferRouter.get('/export', need('alumni.export'), async (req, res, next) => {
  try {
    const withEmail = req.can('contacts.email.export'), withPhone = req.can('contacts.phone.export');
    const { rows } = await pool.query(`SELECT a.*,c.email_ciphertext,c.phone_ciphertext,d.name AS branch FROM alumni a LEFT JOIN departments d ON d.id=a.department_id LEFT JOIN alumni_contacts c ON c.alumni_id=a.id WHERE ($1='' OR a.graduation_year::text=$1) AND ($2='' OR d.name ILIKE $2) AND ($3='' OR a.country ILIKE $3) AND ($4='' OR a.company ILIKE $4) ORDER BY a.full_name`, ['batch', 'department', 'country', 'company'].map((k) => String(req.query[k] || '').trim()));
    const lines = [['Name of Student', 'Pass Out Year', 'Email', 'City', 'Country', 'Designation', 'Company', 'LinkedIn', 'Higher Education', 'Source', 'Status', 'Branch', 'MOB', 'Juit degree level'],
      ...rows.map((a) => [a.full_name, a.graduation_year, withEmail && a.email_ciphertext ? decrypt(a.email_ciphertext) : '', a.city, a.country, a.designation, a.company, a.linkedin_url, a.higher_education, a.source_reference, a.status, a.branch, withPhone && a.phone_ciphertext ? decrypt(a.phone_ciphertext) : '', a.juit_degree_level])];
    await pool.query(`INSERT INTO audit_logs(actor_admin_id,action,entity_type,metadata,ip_address) VALUES($1,'export','alumni',$2,$3)`, [req.adminId, { rows: rows.length, withEmail, withPhone }, req.ip]);
    res.attachment('juit-alumni.csv').type('text/csv').send('\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n'));
  } catch (e) { next(e); }
});
