// No database needed: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import { countPlan, planImport } from '../../src/lib/import-plan.js';

const HEAD = ['name', 'completed', 'email', 'phone', 'branch', 'city', 'reg', 'father', 'company'];
const sheet = (...rows) => ({ col: { ...Object.fromEntries(HEAD.map((h, i) => [h, i])), scroll: -1, roll: -1 }, rows: rows.map((r, i) => ({ n: i + 2, row: r })) });
const row = (o) => HEAD.map((h) => o[h] ?? '');
// A tiny stand-in for the tables, applying a plan the way the importer does.
function store(records = []) {
  let next = records.length;
  return { records, apply(file, options) {
    const plan = planImport(file, records, options);
    for (const a of plan) {
      if (a.action === 'new') records.push({ id: `id${++next}`, name: a.v.name, year: a.y, email: a.email, phone: a.phone, department: a.v.branch, city: a.v.city, reg: a.reg, father: a.v.father, company: a.v.company, status: 'draft' });
      if (a.action === 'update') { const r = records.find((x) => x.id === a.target); for (const c of a.changes) r[c.field] = c.to; }
    }
    return plan;
  } };
}
const A = { name: 'Example Alumni A', completed: '2020', email: 'old@example.com', phone: '9000000001' };
const person = (o) => ({ id: 'x1', name: 'Asha Rao', year: 2019, status: 'draft', ...o });
const one = (existing, file, options = { mode: 'update' }) => planImport(sheet(row(file)), existing, options)[0];

test('required scenario: re-upload updates the same record, with no duplicate', () => {
  const db = store();
  db.apply(sheet(row(A)), { mode: 'update' });
  const id = db.records[0].id;
  const plan = db.apply(sheet(row({ ...A, email: 'new@example.com', phone: '9000000002' })), { mode: 'update' });
  assert.equal(plan[0].status, 'update');
  assert.deepEqual(plan[0].changes.map((c) => [c.field, c.from, c.to]), [['email', 'old@example.com', 'new@example.com'], ['phone', '9000000001', '9000000002']]);
  assert.equal(db.records.length, 1);
  assert.equal(db.records[0].id, id);
  assert.equal(db.records[0].email, 'new@example.com');
  assert.equal(db.records[0].phone, '9000000002');
});

test('an identical re-upload is unchanged, and blank cells erase nothing', () => {
  const db = store();
  db.apply(sheet(row(A)));
  assert.equal(db.apply(sheet(row(A)), { mode: 'update' })[0].status, 'unchanged');
  assert.equal(db.apply(sheet(row({ name: A.name, completed: '2020' })), { mode: 'update' })[0].status, 'unchanged');
  assert.equal(db.records[0].email, A.email);
});

test('phone formatting and email case are not changes', () => {
  const r = one([person({ email: 'a@x.in', phone: '+91 98765-43210' })], { name: 'asha  rao', completed: '2019', email: 'A@X.IN', phone: '9876543210' });
  assert.equal(r.status, 'unchanged');
});

test('two people with the same name and batch are never merged by guesswork', () => {
  const two = [person({ department: 'CSE', email: 'one@x.in' }), person({ id: 'x2', department: 'ECE', email: 'two@x.in' })];
  assert.equal(one(two, { name: 'Asha Rao', completed: '2019', phone: '9111111111' }).status, 'review');
  const byDept = one(two, { name: 'Asha Rao', completed: '2019', branch: 'ECE', phone: '9111111111' });
  assert.deepEqual([byDept.status, byDept.target], ['update', 'x2']);
  const byEmail = one(two, { name: 'Asha Rao', completed: '2019', email: 'one@x.in', city: 'Pune' });
  assert.deepEqual([byEmail.status, byEmail.target], ['update', 'x1']);
});

test('a single namesake with a different department or father needs review', () => {
  assert.equal(one([person({ department: 'CSE' })], { name: 'Asha Rao', completed: '2019', branch: 'Civil', city: 'Pune' }).status, 'review');
  assert.equal(one([person({ father: 'R Rao' })], { name: 'Asha Rao', completed: '2019', father: 'S Rao', city: 'Pune' }).status, 'review');
  // ...but a department change is an ordinary update when the contact proves it is the same person.
  assert.equal(one([person({ department: 'CSE', email: 'a@x.in' })], { name: 'Asha Rao', completed: '2019', branch: 'IT', email: 'a@x.in' }).status, 'update');
});

test('registration numbers identify people', () => {
  const have = [person({ reg: '191001' })];
  assert.equal(one(have, { name: 'Asha Rao', completed: '2019', reg: '191001', email: 'n@x.in' }).status, 'update');
  assert.equal(one(have, { name: 'Asha Rao', completed: '2019', reg: '191999' }).status, 'new');
  assert.equal(one(have, { name: 'Someone Else', completed: '2011', reg: '191001' }).status, 'review');
});

test('cross-matched, archived and unreadable records go to review', () => {
  const two = [person({}), person({ id: 'x2', name: 'Other Person', email: 'o@x.in' })];
  assert.equal(one(two, { name: 'Asha Rao', completed: '2019', email: 'o@x.in' }).status, 'review');
  assert.equal(one([person({ status: 'archived' })], { name: 'Asha Rao', completed: '2019', city: 'Pune' }).status, 'review');
  assert.equal(one([person({ unreadable: true })], { name: 'Asha Rao', completed: '2019', city: 'Pune' }).status, 'review');
});

test('namesakes inside one file are not folded into one another', () => {
  const plan = planImport(sheet(row({ name: 'Asha Rao', completed: '2019' }), row({ name: 'Asha Rao', completed: '2019' })), [], { mode: 'update' });
  assert.deepEqual(plan.map((p) => p.status), ['new', 'review']);
});

test('insert mode never changes a record without a decision', () => {
  const have = [person({})], file = { name: 'Asha Rao', completed: '2019', city: 'Pune' };
  assert.equal(one(have, file, { mode: 'insert' }).action, 'skip');
  assert.equal(one(have, file, { mode: 'insert', decisions: { 2: { action: 'update', alumniId: 'x1' } } }).action, 'update');
  assert.equal(one(have, file, { mode: 'insert', decisions: { 2: { action: 'update', alumniId: 'not-offered' } } }).action, 'skip');
  assert.equal(one(have, file, { mode: 'update', decisions: { 2: { action: 'skip' } } }).action, 'skip');
});

test('invalid rows and missing fields are counted', () => {
  const plan = planImport(sheet(row({ completed: '2019' }), row({ name: 'No Year' }), row({ name: 'Bad Year', completed: 'soon' })), []);
  const c = countPlan(plan);
  assert.deepEqual([c.invalid, c.missing], [3, 2]);
});

test('2,000 rows plan quickly and re-plan as unchanged', () => {
  const rows = Array.from({ length: 2000 }, (_, i) => row({ name: `Person ${i}`, completed: '2015', email: `p${i}@x.in`, phone: String(9000000000 + i) }));
  const db = store(), started = Date.now();
  db.apply(sheet(...rows));
  const again = db.apply(sheet(...rows), { mode: 'update' });
  assert.equal(countPlan(again).unchanged, 2000);
  assert.equal(db.records.length, 2000);
  assert.ok(Date.now() - started < 5000);
});

test('two rows can never both write to one record', () => {
  const plan = planImport(sheet(row({ name: 'Asha Rao', completed: '2019', city: 'Pune' }), row({ name: 'Asha Rao', completed: '2019', city: 'Goa' })), [person({})], { mode: 'insert', decisions: { 2: { action: 'update', alumniId: 'x1' }, 3: { action: 'update', alumniId: 'x1' } } });
  assert.deepEqual(plan.map((p) => p.action), ['update', 'skip']);
});
