import { pool } from './pool.js';
export const defaults = { profile_updates_open: true, notify_rejections: true, session_hours: 8, support_email: '', announcement: '' };
export async function getSettings() {
  const { rows } = await pool.query('SELECT key,value FROM app_settings');
  return { ...defaults, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
