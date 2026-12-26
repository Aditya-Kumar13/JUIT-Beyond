// Usage: npm run import -w server -- /full/path/alumni.xlsx
import fs from 'node:fs';
import { pool } from './pool.js';
import { importFile } from './importer.js';
try {
  const { added, skipped } = await importFile(fs.readFileSync(process.argv[2]), { commit: true });
  console.log(`Added ${added} drafts, skipped ${skipped.length}.\n${skipped.join('\n')}`);
} finally { await pool.end(); }
