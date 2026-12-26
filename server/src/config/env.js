import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
import { z } from 'zod';
const schema = z.object({ NODE_ENV: z.enum(['development','test','production']).default('development'), PORT: z.coerce.number().default(5000), CLIENT_URL: z.string().url(), DATABASE_URL: z.string().min(1), SESSION_SECRET: z.string().min(32), CONTACT_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/), COOKIE_SECURE: z.enum(['true','false']).default('false') });
const parsed = schema.safeParse(process.env);
if (!parsed.success) { console.error(parsed.error.flatten().fieldErrors); throw new Error('Invalid environment configuration'); }
export const env = parsed.data;
if (env.NODE_ENV === 'production') {
  if (/^replace-/i.test(env.SESSION_SECRET) || new Set(env.SESSION_SECRET).size < 8) throw new Error('SESSION_SECRET is a placeholder or too simple. Generate a random one.');
  if (new Set(env.CONTACT_ENCRYPTION_KEY.toLowerCase()).size < 8) throw new Error('CONTACT_ENCRYPTION_KEY is too simple. Use: openssl rand -hex 32');
  if (env.COOKIE_SECURE !== 'true') throw new Error('COOKIE_SECURE must be true in production.');
  if (!process.env.SMTP_URL) console.warn('WARNING: SMTP_URL is not set, so no verification, reset or rejection emails will be sent.');
}
