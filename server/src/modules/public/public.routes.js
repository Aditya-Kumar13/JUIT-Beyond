import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { encrypt, lookup } from '../../db/crypto.js';
import { sendVerification } from '../../db/mail.js';
import { getSettings } from '../../db/settings.js';
export const publicRouter = Router();
const MIN = 3; // smaller groups are never shown, to protect privacy
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 });
const schema = z.object({ publicProfileConsent: z.literal(true), fullName: z.string().trim().min(2).max(160), email: z.string().email().max(254), graduationYear: z.number().int().min(1960).max(2100), city: z.string().max(120), country: z.string().max(120), designation: z.string().max(160), company: z.string().max(160), departmentId: z.string().uuid().optional(), biography: z.string().max(3000).optional(), linkedinUrl: z.string().max(300).regex(/^(https:\/\/.+)?$/).optional(), higherEducation: z.string().max(200).optional() });
publicRouter.get('/site', (_req, res, next) => getSettings().then((c) => res.json({ announcement: c.announcement, supportEmail: c.support_email }), next));
publicRouter.post('/profile-updates', limit, async (req, res, next) => {
  try {
    if (!(await getSettings()).profile_updates_open) return res.status(403).json({ message: 'Profile updates are closed at the moment.' });
    const p = schema.safeParse(req.body);
    if (!p.success) return res.status(422).json({ message: 'Check the form fields and try again.' });
    const x = z.object({ timeline: z.array(z.object({ kind: z.enum(['education', 'experience']), title: z.string().trim().min(2).max(160), organisation: z.string().max(160).default(''), start_year: z.number().int().min(1950).max(2100).nullable(), end_year: z.number().int().min(1950).max(2100).nullable() })).max(10).default([]),
      privacy: z.object({ timeline: z.boolean() }).optional() }).safeParse(req.body);
    if (!x.success) return res.status(422).json({ message: 'Check the timeline entries.' });
    const d = p.data, email = d.email.toLowerCase();
    const target = (await pool.query('SELECT alumni_id FROM alumni_contacts WHERE email_lookup_hash=$1', [lookup(email)])).rows[0];
    // Same reply either way, so this form cannot be used to test whether an email is on file.
    const pending = target && (await pool.query(`SELECT id FROM alumni_submissions WHERE email_lookup_hash=$1 AND submission_type='profile_update' AND status='pending'`, [lookup(email)])).rows[0];
    if (pending) sendVerification(pending.id, email);
    else if (target) { const made = await pool.query(`INSERT INTO alumni_submissions(full_name,email_ciphertext,email_lookup_hash,graduation_year,city,country,designation,company,submission_type,target_alumni_id,department_id,biography,linkedin_url,higher_education) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'profile_update',$9,$10,$11,$12,$13) RETURNING id`, [d.fullName, encrypt(email), lookup(email), d.graduationYear, d.city, d.country, d.designation, d.company, target.alumni_id, d.departmentId ?? null, d.biography ?? '', d.linkedinUrl ?? '', d.higherEducation ?? '']); await pool.query('UPDATE alumni_submissions SET extras=$2 WHERE id=$1', [made.rows[0].id, JSON.stringify(x.data)]); sendVerification(made.rows[0].id, email); }
    res.status(202).json({ ok: true });
  } catch (e) { next(e); }
});
