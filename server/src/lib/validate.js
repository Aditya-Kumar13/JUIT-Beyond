// Dependency-free input checks, shared by routes and unit tests.

/** Only real Google Forms addresses over HTTPS are accepted. */
export function isGoogleFormUrl(value) {
  let u;
  try { u = new URL(value); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  if (u.hostname === 'forms.gle') return /^\/[\w-]+\/?$/.test(u.pathname);
  return u.hostname === 'docs.google.com' && /^\/forms\/(u\/\d+\/)?d\/(e\/)?[\w-]{10,}(\/[\w-]*)?$/.test(u.pathname);
}

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
/** The type comes from the file's own first bytes, never from its name or the request header. */
export function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
