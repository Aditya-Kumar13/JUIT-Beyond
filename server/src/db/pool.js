import pg from 'pg';
import { env } from '../config/env.js';
export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false });
