// Browser tests. The API is mocked, so no database is needed.
// Start the app (npm run dev), then: npm run test:ui     (BASE_URL overrides http://localhost:5173)
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { ids, mockApi } from './fixtures.js';

const BASE = process.env.BASE_URL || 'http://localhost:5173';
let browser;
test.before(async () => { browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); });
test.after(() => browser.close());
async function open(path, options = {}) {
  const page = await browser.newPage({ viewport: options.viewport ?? { width: 1280, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const calls = await mockApi(page, options);
  await page.goto(BASE + path);
  return { page, calls, errors };
}
const text = (page) => page.locator('body').innerText();

test('header shows both genuine logos, undistorted, and a labelled placeholder', async () => {
  const { page } = await open('/events');
  const logos = page.locator('.brand img');
  assert.equal(await logos.count(), 2);
  for (const img of await logos.all()) {
    await img.evaluate((i) => i.decode());
    const r = await img.evaluate((i) => ({ natural: i.naturalWidth / i.naturalHeight, shown: i.getBoundingClientRect().width / i.getBoundingClientRect().height }));
    assert.ok(Math.abs(r.natural - r.shown) < 0.03, JSON.stringify(r));
  }
  assert.equal(await page.getByRole('img', { name: 'JUIT Beyond logo placeholder' }).count(), 0);
  await page.close();
});

for (const role of ['admin', 'super']) {
  test(`${role}: Show email stays inside its own record; missing and failed are reported there`, async () => {
    const { page } = await open('/admin/login', { role });
    const rows = page.locator('.row').filter({ hasText: 'Test Person' });
    await rows.nth(0).getByRole('button', { name: 'Show email for Test Person One' }).click();
    await rows.nth(0).getByText('one@example.test').waitFor();
    assert.ok(!(await rows.nth(1).innerText()).includes('one@example.test'));
    assert.ok(!(await page.locator('.dash > p[role=status]').innerText()).includes('@'));
    await rows.nth(1).getByRole('button', { name: /Show email/ }).click();
    await rows.nth(1).getByText('Email not available for this alumnus').waitFor();
    await rows.nth(2).getByRole('button', { name: /Show email/ }).click();
    await rows.nth(2).getByRole('alert').waitFor();
    assert.equal(await page.getByRole('alert').count(), 1);
    assert.ok(await rows.nth(0).getByText('one@example.test').isVisible(), 'not overwritten');
    await rows.nth(0).getByRole('button', { name: /Hide email/ }).click();
    assert.equal(await page.getByText('one@example.test').count(), 0);
    await rows.nth(0).getByRole('button', { name: /Show phone/ }).click();
    await rows.nth(0).getByText('+91 90000 00001').waitFor();
    await page.close();
  });

  test(`${role}: records list and detail show contact information`, async () => {
    const { page } = await open('/admin/alumni', { role });
    await page.getByText('+91 90000 00001').waitFor();
    assert.ok((await text(page)).includes('Phone not available for this alumnus'));
    await page.getByRole('button', { name: 'Edit Test Person One' }).click();
    const summary = await page.locator('.summary').innerText();
    for (const part of ['Test Person One', '2020', 'CSE', 'Shimla, India', '+91 90000 00001', 'example-university.test']) assert.ok(summary.includes(part), part);
    await page.close();
  });
}

test('signed-out visitors are sent to sign in and see no contact details', async () => {
  const { page } = await open('/admin/alumni', { role: 'public' });
  await page.getByRole('heading', { name: 'Admin Sign In' }).waitFor();
  assert.ok(!(await text(page)).includes('90000'));
  await page.close();
});

test('events: filters, dates, poster fallback and Google Form button', async () => {
  const { page } = await open('/events');
  const first = page.locator('.ev').first();
  await first.waitFor();
  assert.equal(await page.locator('.ev').count(), 2);
  assert.equal(await first.locator('.day').innerText(), '5');
  assert.ok((await first.locator('.year-time').innerText()).includes('5:30 PM'));
  assert.ok(await first.locator('.day').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)) >= 52);
  const register = first.getByRole('link', { name: /Register for Event/ });
  assert.equal(await register.getAttribute('href'), 'https://forms.gle/TestForm123');
  assert.equal(await register.getAttribute('target'), '_blank');
  assert.equal(await page.getByRole('link', { name: /Register for Event/ }).count(), 1);
  assert.equal(await page.locator('.poster-none').count(), 1);
  await page.getByRole('button', { name: /Past/ }).click();
  assert.equal(await page.locator('.ev').count(), 1);
  assert.equal(await page.getByRole('link', { name: /Register for Event/ }).count(), 0, 'no registration after the date');
  await page.close();
});

test('event detail shows poster, date and registration; no sign-up form', async () => {
  const { page } = await open('/events/reunion');
  await page.getByRole('heading', { name: 'Test Reunion' }).waitFor();
  assert.equal(await page.getByRole('img', { name: 'Poster for Test Reunion' }).count(), 1);
  assert.equal(await page.getByRole('link', { name: /Register for Event/ }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Sign up' }).count(), 0);
  assert.equal(await page.getByRole('link', { name: /All events/ }).getAttribute('href'), '/events');
  await page.close();
});

test('event editor: poster preview, file validation and save order', async () => {
  const { page, calls } = await open('/admin/content');
  const file = page.getByLabel(/Event poster/);
  await file.setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await page.getByText('Use a JPG, PNG or WebP image.').waitFor();
  await file.setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a00000000', 'hex') });
  await page.getByRole('img', { name: 'Poster preview' }).waitFor();
  await page.getByLabel('Title', { exact: true }).fill('New event');
  await page.getByLabel('Text', { exact: true }).fill('Details');
  await page.getByLabel('Event date').fill('2099-01-01');
  await page.getByLabel(/Google Form Registration Link/).fill('https://forms.gle/abc123');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByText('Saved.').waitFor();
  const posts = calls.filter((c) => c.method === 'POST');
  assert.deepEqual(posts.map((c) => c.path), ['/admin/posts', '/admin/photo/post/new-event']);
  assert.equal(JSON.parse(posts[0].body).googleFormUrl, 'https://forms.gle/abc123');
  await page.close();
});

test('where are they: counts, selection, empty states, errors and return', async () => {
  const { page } = await open('/map');
  const list = page.locator('.state-list');
  await list.waitFor();
  assert.deepEqual((await list.locator('button > span:first-child').allInnerTexts()), ['Uttar Pradesh', 'Haryana']);
  await list.getByRole('button', { name: /Uttar Pradesh/ }).click();
  await page.locator('.people li').nth(1).waitFor();
  assert.ok((await page.locator('.people').innerText()).includes('ECE · Batch 2018'));
  assert.equal(await list.getByRole('button', { name: /Uttar Pradesh/ }).getAttribute('aria-pressed'), 'true');
  await list.getByRole('button', { name: /Haryana/ }).click();
  await page.getByText('Could not load the alumni list.').waitFor();
  await page.getByRole('button', { name: /All states/ }).click();
  assert.equal(await page.locator('.people').count(), 0);
  await page.getByRole('button', { name: /Show all/ }).click();
  assert.equal(await list.locator('li').count(), 3);
  await page.close();
});

test('import preview shows old and new values and lets a row be left out', async () => {
  const { page } = await open('/admin/import');
  await page.getByLabel(/Excel \(\.xlsx\) or CSV file/).setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('Name of Student,Email\n') });
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByText('new@example.com').first().waitFor();
  assert.match(await text(page), /1 to update, 1 unchanged/);
  const confirm = page.getByRole('button', { name: 'Confirm import' });
  assert.equal(await confirm.isDisabled(), false);
  await page.getByLabel('Apply to this record').uncheck();
  assert.equal(await confirm.isDisabled(), true);
  await page.close();
});

test('registration form requires its fields', async () => {
  const { page, calls } = await open('/register');
  await page.getByRole('button', { name: 'Send for review' }).click();
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  await page.close();
});

test('mobile navigation opens, and Escape closes it', async () => {
  const { page } = await open('/events', { viewport: { width: 375, height: 800 } });
  await page.getByRole('button', { name: 'Open menu' }).click();
  assert.ok(await page.getByRole('link', { name: 'Explore alumni' }).first().isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'Open menu' }).getAttribute('aria-expanded'), 'false');
  await page.close();
});

test('no horizontal scrolling or page errors at any required width', async () => {
  const paths = ['/', '/alumni', '/alumni/p1', '/events', '/events/reunion', '/map', '/batches', '/departments', '/stories', '/achievements', '/register', '/admin/login', '/admin/alumni', '/admin/content', '/admin/import'];
  const problems = [];
  for (const path of paths) {
    const { page, errors } = await open(path);
    for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(80);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 1) problems.push(`${path} @${width}: ${over}px`);
    }
    if (errors.length) problems.push(`${path}: ${errors[0]}`);
    await page.close();
  }
  assert.deepEqual(problems, []);
});
