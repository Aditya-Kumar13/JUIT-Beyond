import { app } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { migrate } from './db/migrate.js';
await migrate(); // a missed migration caused 'column "featured" does not exist'
// An import interrupted by a restart never committed, so nothing was changed; just mark it.
await pool.query("UPDATE import_jobs SET status='failed',error='Interrupted by a restart. No records were changed.',completed_at=now() WHERE status='running'");
import { geo } from './db/geo.js';
geo(); // build the place index now so the first map visitor does not wait
const server = app.listen(env.PORT,()=>console.log(`JUIT Beyond API listening on ${env.PORT}`));
async function shutdown(){ server.close(async()=>{await pool.end();process.exit(0);}); }
process.on('SIGTERM',shutdown); process.on('SIGINT',shutdown);
