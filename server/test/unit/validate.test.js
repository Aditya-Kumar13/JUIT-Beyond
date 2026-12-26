import test from 'node:test';
import assert from 'node:assert/strict';
import { isGoogleFormUrl, sniffImage } from '../../src/lib/validate.js';

test('only HTTPS Google Forms links are accepted', () => {
  for (const ok of ['https://forms.gle/AbC123xyz', 'https://docs.google.com/forms/d/e/1FAIpQLSd_abcdefghij/viewform?usp=sf_link', 'https://docs.google.com/forms/d/1abcdefghijKLM/viewform']) assert.equal(isGoogleFormUrl(ok), true, ok);
  for (const no of ['', 'forms.gle/x', 'http://forms.gle/AbC', 'https://evil.com/forms/d/e/1FAIpQLSd_abcdefghij', 'https://docs.google.com.evil.com/forms/d/e/1FAIpQLSd_abcdefghij', 'https://docs.google.com/document/d/1abcdefghijKLM', 'https://a@forms.gle/x', 'javascript:alert(1)', 'https://forms.gle/']) assert.equal(isGoogleFormUrl(no), false, no);
});

test('image type is read from the bytes', () => {
  const b = (hex) => Buffer.from(hex.padEnd(32, '0'), 'hex');
  assert.equal(sniffImage(b('ffd8ffe0')), 'image/jpeg');
  assert.equal(sniffImage(b('89504e470d0a1a0a')), 'image/png');
  assert.equal(sniffImage(Buffer.from('RIFF0000WEBPVP8 ')), 'image/webp');
  assert.equal(sniffImage(Buffer.from('<svg onload=alert(1)></svg>')), null);
  assert.equal(sniffImage(Buffer.from('GIF89a..........')), null);
});
