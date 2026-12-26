import ExcelJS from 'exceljs';
import { mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';
import { decrypt } from './crypto.js';

export const sheetPath = path.resolve(process.env.REGISTRATIONS_XLSX || fileURLToPath(new URL('../../data/registrations.xlsx', import.meta.url)));
const columns = [['Submitted on', 'created_at'], ['Status', 'status'], ['Name', 'full_name'], ['Email', 'email'], ['Pass-out batch', 'graduation_year'], ['Department', 'department'], ['City', 'city'], ['Country', 'country'], ['Designation', 'designation'], ['Company', 'company'], ['Higher studies', 'higher_education'], ['LinkedIn', 'linkedin_url']];

// Rebuilt from the database each time, so no row is lost if the file is deleted or the server restarts.
async function build() {
  const { rows } = await pool.query(`SELECT s.*, d.name AS department FROM alumni_submissions s LEFT JOIN departments d ON d.id=s.department_id WHERE s.submission_type='new_profile' ORDER BY s.created_at`);
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Registrations', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(([header, key]) => ({ header, key, width: 22 }));
  sheet.getRow(1).font = { bold: true };
  for (const r of rows) sheet.addRow({ ...r, email: r.email_ciphertext ? decrypt(r.email_ciphertext) : '' });
  await mkdir(path.dirname(sheetPath), { recursive: true });
  await book.xlsx.writeFile(`${sheetPath}.tmp`);
  await rename(`${sheetPath}.tmp`, sheetPath);
}
let queue = Promise.resolve();
export function writeSheet() { const run = queue.then(build); queue = run.catch((e) => console.error('Excel sheet not updated (is it open in Excel?):', e.message)); return run; }
