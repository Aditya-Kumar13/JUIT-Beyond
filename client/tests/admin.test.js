// Admin pages and Batches with mocked data. Needs the dev server on port 5173.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

let browser;
test.before(async () => { browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); });
test.after(() => browser.close());
const long = 'a.very.long.address.for.layout.checks@university-example.test';
const mock = {
  '/admin/me': { isSuper: true, can: ['alumni.read', 'alumni.import', 'stories.manage', 'events.manage'] },
  '/admin/super/team': { users: [{ id: '1', email: long, role_id: 'r', is_active: true }], roles: [{ id: 'r', name: 'admin', codes: ['alumni.read'] }], permissions: [{ code: 'alumni.read', description: 'View alumni' }], logs: [] },
  '/admin/super/system': { registration_open: true, profile_updates_open: true, notify_rejections: true, session_hours: 8, support_email: '', announcement: '' },
  '/admin/super/audit': { data: [{ id: '1', action: 'role.change', entity_type: 'role', email: long, created_at: '2026-01-01', metadata: { codes: ['alumni.read'] } }] },
  '/admin/records': { data: [{ id: '00000000-0000-4000-8000-000000000001', full_name: 'Test Person', graduation_year: 2012, status: 'draft', complete: 40, email: long, phone: '' }], total: 1, page: 1, pages: 1, canEdit: true },
  '/admin/analytics': { totals: { total: 3, published: 2, archived: 0, batches: 1, departments: 1, email: 1, phone: 1 }, batches: [{ label: 2012, count: 3 }], states: [{ label: 'Andaman and Nicobar Islands', count: 2 }, { label: 'Dadra and Nagar Haveli and Daman and Diu', count: 1 }], completeness: [], 'By status': [{ label: 'published', count: 3 }], 'By country': [{ label: 'India', count: 3 }], 'By department': [{ label: 'Computer Science and Engineering', count: 3 }] },
  '/public/batches': { data: [{ year: 2012, count: 1 }, { year: 2015, count: 3 }] },
};
const openPage = async (path) => {
  const page = await browser.newPage();
  await page.route('**/api/v1/**', (r) => r.fulfill({ json: mock[new URL(r.request().url()).pathname.replace('/api/v1', '')] ?? { data: [] } }));
  await page.goto(`http://localhost:5173${path}`);
  return page;
};
test('settings and alumni filters have room and still work', async () => {
  const page = await openPage('/admin/team'), toggle = page.getByRole('checkbox', { name: /Registration is open/ });
  await toggle.waitFor();
  await toggle.uncheck();
  assert.equal(await toggle.isChecked(), false);
  assert.ok(await page.locator('form:has(.toggles)').evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft) >= 20));
  await page.goto('http://localhost:5173/admin/alumni');
  await page.getByLabel('Company').fill('Acme');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.getByLabel('Company').inputValue(), '');
  assert.ok(await page.locator('.filters').evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft) >= 20));
  await page.close();
});
for (const [path, expected] of [['/admin/team', 'Administrators'], ['/admin/alumni', 'View profile'], ['/batches', 'Batch of'], ['/admin/analytics', 'Alumni by Indian state']]) {
  test(`${path} renders without sideways scrolling`, async () => {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/v1/**', (r) => r.fulfill({ json: mock[new URL(r.request().url()).pathname.replace('/api/v1', '')] ?? { data: [] } }));
    await page.goto(`http://localhost:5173${path}`);
    await page.getByText(expected).first().waitFor({ timeout: 8000 });
    for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${width}px`);
    }
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `/tmp/${path.split('/').pop()}.png` });
    await page.close();
  });
}
