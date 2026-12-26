// A "link" entry stores the address in `title` and an optional label in `organisation`
// (that is what the admin editor saves). Older entries may be the other way round.
const web = (v) => /^https:\/\/\S+$/i.test(String(v ?? '').trim());

export function linkParts({ title, organisation }) {
  const [href, label] = web(title) ? [title, organisation] : web(organisation) ? [organisation, title] : [null, null];
  if (!href) return null;
  return { href: href.trim(), label: String(label ?? '').trim() || href.trim().replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, '') };
}
