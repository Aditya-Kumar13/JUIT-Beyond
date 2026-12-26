// Sidebar entries and page access, both driven by the permission codes that /admin/me returns.
// The server checks every request itself; this only decides what is worth showing.
// `any` lists codes of which one is enough; `super` means Super Admin only.
export const groups = [
  { label: 'Overview', items: [
    { to: '/admin/login', label: 'Dashboard', icon: 'dashboard' },
    { to: '/admin/analytics', label: 'Analytics', icon: 'chart', any: ['alumni.read'] },
  ] },
  { label: 'Alumni Management', items: [
    { to: '/admin/alumni', label: 'Alumni Directory', icon: 'users', any: ['alumni.read'] },
    { to: '/admin/import', label: 'Import / Export', icon: 'import', any: ['alumni.import', 'alumni.export'] },
    { to: '/map', label: 'Alumni Map', icon: 'map', any: ['alumni.read'] },
  ] },
  { label: 'Content Management', items: [
    { to: '/admin/content?type=story', label: 'Stories', icon: 'story', any: ['stories.manage'] },
    { to: '/admin/content?type=achievement', label: 'Achievements', icon: 'award', any: ['stories.manage'] },
  ] },
  { label: 'Events', items: [
    { to: '/admin/content?type=event', label: 'Events', icon: 'events', any: ['events.manage'] },
  ] },
  { label: 'Administration', items: [
    { to: '/admin/team', label: 'Team and Roles', icon: 'team', super: true },
    { to: '/admin/team#settings', label: 'Site Settings', icon: 'settings', super: true },
    { to: '/admin/password', label: 'Change Password', icon: 'key' },
  ] },
];

export const allowed = (rule, me) => Boolean(me) && (rule.super ? Boolean(me.isSuper) : !rule.any || rule.any.some((c) => me.can.includes(c)));
export const visibleGroups = (me) => groups.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i, me)) })).filter((g) => g.items.length);

const contentType = { story: ['stories.manage'], achievement: ['stories.manage'], event: ['events.manage'] };
export function pageRule(pathname, search = '') {
  const path = pathname.replace(/\/[0-9a-f-]{36}$/i, '').replace(/\/$/, '') || '/';
  if (path === '/admin/content') return { any: contentType[new URLSearchParams(search).get('type')] ?? ['stories.manage', 'events.manage'] };
  if (path === '/admin/team') return { super: true };
  const item = groups.flatMap((g) => g.items).find((i) => i.to === path);
  return item ?? {};
}

export function isActive(to, { pathname, search, hash }) {
  const url = new URL(to, 'http://x');
  if (url.pathname === '/admin/alumni') return pathname === url.pathname || pathname.startsWith(`${url.pathname}/`);
  if (url.pathname !== pathname) return false;
  if (url.pathname === '/admin/team') return (url.hash === '#settings') === (hash === '#settings');
  return (url.searchParams.get('type') ?? '') === (new URLSearchParams(search).get('type') ?? '');
}
