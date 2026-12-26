// Needs a disposable, migrated database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db/pool.js';
import { importFile } from '../src/db/importer.js';

test('import: dry run, insert, then update by email', async (t) => {
  t.after(() => pool.end());
  const id = Date.now();
  const csv = (company) => Buffer.from(`Name of Student,Pass Out Year,Email,Company\nImport ${id},2018,i${id}@example.com,${company}\n,2018,,\n`);
  const count = async () => (await pool.query('SELECT company FROM alumni WHERE full_name=$1', [`Import ${id}`])).rows;
  assert.equal((await importFile(csv('One'), { commit: false })).added, 1);
  assert.equal((await count()).length, 0);
  const first = await importFile(csv('One'), { commit: true });
  assert.equal(first.skipped.length, 1);
  assert.equal((await importFile(csv('Two'), { commit: true })).added, 0);
  assert.equal((await count())[0].company, 'One');
  assert.equal((await importFile(csv('Two'), { commit: true, mode: 'update' })).updated, 1);
  assert.deepEqual(await count(), [{ company: 'Two' }]);
});
