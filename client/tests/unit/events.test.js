import test from 'node:test';
import assert from 'node:assert/strict';
import { dateParts, registrationUrl, splitEvents, today } from '../../src/lib/events.js';

test('a calendar date never shifts with the time zone', () => {
  assert.deepEqual(dateParts('2026-01-01', '00:05'), { day: '1', month: 'Jan', year: '2026', time: '12:05 AM', long: '1 January 2026' });
  assert.equal(today(new Date('2026-12-23T19:00:00Z')), '2026-12-24');
});
test('upcoming includes today; past events offer no registration', () => {
  const rows = [{ id: 1, event_date: '2026-12-24' }, { id: 2, event_date: '2026-12-23' }, { id: 3, event_date: '2027-01-02', featured: true }];
  const g = splitEvents(rows, '2026-12-24');
  assert.deepEqual([g.upcoming.map((e) => e.id), g.past.map((e) => e.id)], [[3, 1], [2]]);
  const url = 'https://forms.gle/x';
  assert.equal(registrationUrl({ event_date: '2026-12-24', google_form_url: url }, '2026-12-24'), url);
  assert.equal(registrationUrl({ event_date: '2026-12-23', google_form_url: url }, '2026-12-24'), null);
  assert.equal(registrationUrl({ event_date: '2027-01-01', google_form_url: 'javascript:alert(1)' }, '2026-12-24'), null);
});
