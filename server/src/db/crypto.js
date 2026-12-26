import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
const key = Buffer.from(env.CONTACT_ENCRYPTION_KEY, 'hex');
export const lookup = (v) => createHash('sha256').update(v).digest('hex');
export function encrypt(v) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([c.update(v, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); }
export function decrypt(b) { const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
export function hashPassword(p, salt = randomBytes(16).toString('hex')) { return `${salt}:${scryptSync(p, salt, 64).toString('hex')}`; }
export const checkPassword = (p, stored) => timingSafeEqual(Buffer.from(hashPassword(p, stored.split(':')[0])), Buffer.from(stored));
export const slugify = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alumni'}-${randomBytes(3).toString('hex')}`;
