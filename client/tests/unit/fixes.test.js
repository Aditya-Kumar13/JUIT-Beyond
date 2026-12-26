import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistration } from '../../src/lib/registration.js';
import { linkParts } from '../../src/lib/links.js';
import { postPath } from '../../src/lib/paths.js';
import { checkImage } from '../../src/lib/images.js';
import { visibleGroups, pageRule, allowed } from '../../src/admin/nav.js';

const good = { fullName: 'Asha', email: 'a@b.co', graduationYear: '2018', publicProfileConsent: true };
test('registration limits match the server', () => {
  assert.deepEqual(validateRegistration(good), {});
  for (const [key, max] of [['city', 120], ['country', 120], ['designation', 160], ['company', 160], ['higherEducation', 200]]) {
    assert.deepEqual(validateRegistration({ ...good, [key]: 'x'.repeat(max) }), {});
    assert.ok(validateRegistration({ ...good, [key]: 'x'.repeat(max + 1) })[key], key);
  }
  assert.ok(validateRegistration({ ...good, linkedinUrl: 'http://x' }).linkedinUrl);
  assert.ok(validateRegistration({ ...good, title0: 'a' }).title0);
  assert.ok(validateRegistration({ ...good, start1: '2020' }).title1);
});
test('links saved by the admin editor are clickable; unsafe addresses are not', () => {
  assert.equal(linkParts({ title: 'https://github.com/a', organisation: 'GitHub' }).href, 'https://github.com/a');
  assert.equal(linkParts({ title: 'javascript:alert(1)', organisation: '' }), null);
});
test('post addresses, image checks and navigation rules', () => {
  assert.equal(postPath({ kind: 'achievement', slug: 'x' }), '/achievements/x');
  assert.equal(checkImage({ type: 'image/png', size: 4 * 1024 * 1024 }), '');
  assert.ok(checkImage({ type: 'image/png', size: 4 * 1024 * 1024 + 1 }));
  const events = { isSuper: false, can: ['events.manage'] };
  assert.deepEqual(visibleGroups(events).flatMap((g) => g.items.map((i) => i.label)), ['Dashboard', 'Events', 'Change Password']);
  assert.equal(allowed(pageRule('/admin/content', '?type=story'), events), false);
  assert.equal(allowed(pageRule('/admin/alumni/11111111-1111-4111-8111-111111111111'), events), false);
});
