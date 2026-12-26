import nodemailer from 'nodemailer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
const sign = (v) => createHmac('sha256', env.SESSION_SECRET).update(v).digest('hex');
// Signed, expiring link tokens. "extra" (a password hash) makes reset links single-use.
export function makeToken(purpose, id, hours, extra = '') { const exp = Date.now() + hours * 3600000; return `${id}.${exp}.${sign(`${purpose}.${id}.${exp}.${extra}`)}`; }
export function checkToken(purpose, token, extra = '') {
  const [id, exp, mac] = String(token).split('.');
  return mac?.length === 64 && Number(exp) > Date.now() && timingSafeEqual(Buffer.from(mac), Buffer.from(sign(`${purpose}.${id}.${exp}.${extra}`)));
}
// Never throws: a mail problem must not lose a registration.
export async function sendLink(to, subject, path, token) {
  const link = `${env.CLIENT_URL}${path}#${token}`;
  try {
    if (process.env.SMTP_URL) await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM, to, subject, text: `${subject}:\n${link}\n\nIf you did not ask for this, ignore this email.` });
    else if (env.NODE_ENV !== 'production') console.log(`[mail not configured] ${subject}: ${link}`);
    else console.error('SMTP_URL is not set; email not sent.');
  } catch (e) { console.error('Email failed:', e.message); }
}
export const sendVerification = (id, email) => sendLink(email, 'Verify your email for JUIT Beyond', '/verify-email', makeToken('verify', id, 48));
// Never throws: the rejection is already saved.
export async function sendRejection(to, reason, contact) {
  const text = `Your submission to JUIT Beyond was not approved.\n\nReason: ${reason}${contact ? `\n\nQuestions: ${contact}` : ''}`;
  try {
    if (process.env.SMTP_URL) await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM, to, subject: 'Your JUIT Beyond submission', text });
    else console.log('[mail not configured] rejection email not sent.');
  } catch (e) { console.error('Email failed:', e.message); }
}
