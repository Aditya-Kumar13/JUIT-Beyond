import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool } from '../../db/pool.js';
import { createHash, randomBytes, createCipheriv } from 'node:crypto';
import { env } from '../../config/env.js';

function encryptPrivateValue(value) {
  const key = Buffer.from(env.CONTACT_ENCRYPTION_KEY, 'hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export const submissionsRouter = Router();
import { writeSheet } from '../../db/registrations-sheet.js';
import { sendVerification } from '../../db/mail.js';
const submissionSchema = z.object({ fullName:z.string().trim().min(2).max(160), email:z.string().email().max(254), graduationYear:z.number().int().min(1960).max(2100), departmentId:z.string().uuid().optional(), city:z.string().max(120).optional(), country:z.string().max(120).optional(), designation:z.string().max(160).optional(), company:z.string().max(160).optional(), higherEducation:z.string().max(200).optional(), linkedinUrl:z.string().max(300).regex(/^(https:\/\/.+)?$/).optional(), publicProfileConsent:z.literal(true) });
submissionsRouter.post('/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), async (req,res,next)=>{
  try {
    if (!(await pool.query("SELECT enabled FROM system_settings WHERE key='registration_open'")).rows[0]?.enabled) return res.status(403).json({ message: 'Registration is closed at the moment.' });
    const input = submissionSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();
    const encryptedEmail = encryptPrivateValue(normalizedEmail);
    const emailLookupHash = createHash('sha256').update(normalizedEmail).digest('hex');
    const pending = (await pool.query(`SELECT id FROM alumni_submissions WHERE email_lookup_hash=$1 AND submission_type='new_profile' AND status='pending'`, [emailLookupHash])).rows[0];
    if (pending) { sendVerification(pending.id, normalizedEmail); return res.status(201).json({ success:true, message:'Submission received for admin review', data:{ id:pending.id, status:'pending' } }); }
    const result = await pool.query(`INSERT INTO alumni_submissions (full_name,email_ciphertext,email_lookup_hash,graduation_year,department_id,city,country,designation,company,public_profile_consent,higher_education,linkedin_url,submission_type,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'new_profile','pending') RETURNING id,status,created_at`, [input.fullName,encryptedEmail,emailLookupHash,input.graduationYear,input.departmentId ?? null,input.city ?? null,input.country ?? null,input.designation ?? null,input.company ?? null,input.publicProfileConsent,input.higherEducation ?? '',input.linkedinUrl ?? '']);
    writeSheet().catch(() => {}); // logged inside; never blocks a registration
    sendVerification(result.rows[0].id, normalizedEmail);
    res.status(201).json({ success:true, message:'Submission received for admin review', data:result.rows[0] });
  } catch(err) { if(err.name==='ZodError') return res.status(422).json({success:false,code:'VALIDATION_ERROR',errors:err.flatten()}); next(err); }
});
