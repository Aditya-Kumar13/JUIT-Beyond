import { pool } from './pool.js';
import { hashPassword } from './crypto.js';
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password || password.length < 12) console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).');
else { await pool.query(`INSERT INTO admin_users(email,password_hash,display_name) VALUES($1,$2,'Admin') ON CONFLICT(email) DO UPDATE SET password_hash=$2`, [email.toLowerCase(), hashPassword(password)]); await pool.query(`INSERT INTO admin_roles SELECT u.id,r.id FROM admin_users u, roles r WHERE u.email=$1 AND r.name='super_admin' ON CONFLICT DO NOTHING`, [email.toLowerCase()]); console.log('Super Admin saved.'); }
await pool.end();
