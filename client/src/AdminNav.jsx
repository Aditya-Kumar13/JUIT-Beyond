import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';

const icon = (d) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={d} /></svg>;
export default function AdminNav() {
  const [me, setMe] = useState(null), [min, setMin] = useState(() => localStorage.getItem('admin-nav') === 'min');
  const toggle = () => { setMin(!min); localStorage.setItem('admin-nav', min ? '' : 'min'); };
  useEffect(() => {
    const load = () => fetch('/api/v1/admin/overview?sp=1&dp=1').then((r) => r.ok ? r.json() : null).then(setMe).catch(() => setMe(null));
    load(); window.addEventListener('auth', load); return () => window.removeEventListener('auth', load);
  }, []);
  if (!me?.can) return null;
  const can = (c) => me.can.includes(c);
  const items = [['/admin/login', 'Dashboard', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', true], ['/admin/alumni', 'Records', 'M4 6h16M4 12h16M4 18h16', can('alumni.read')], ['/admin/import', 'Import', 'M12 3v12m-5-5 5 5 5-5M4 21h16', can('alumni.import')], ['/admin/content', 'Content', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', can('stories.manage') || can('events.manage')], ['/admin/analytics', 'Analytics', 'M5 21V10M12 21V4M19 21v-7', can('alumni.read')], ['/admin/team', 'Team', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-8 14-8 14 0M17 8v6M20 11h-6', me.isSuper], ['/admin/password', 'Password', 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', true]];
  return <nav className={`admin-nav ${min ? 'min' : ''}`} aria-label="Administration"><button type="button" className="linklike collapse" aria-expanded={!min} onClick={toggle}>{min ? '»' : '« Collapse'}</button>{items.filter((i) => i[3]).map(([to, label, d]) => <NavLink key={to} to={to} title={label} end={to === '/admin/login'}>{icon(d)}<span>{label}</span></NavLink>)}</nav>;
}
