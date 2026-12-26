// One frame for every admin page: the sidebar stays mounted while the page beside it changes.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import { allowed, pageRule } from './nav.js';
import { Crumbs, Forbidden, Skeleton } from '../ui.jsx';

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

export default function AdminLayout() {
  const { pathname, search } = useLocation();
  const [me, setMe] = useState(undefined);
  useEffect(() => {
    let live = true;
    const check = () => fetch('/api/v1/admin/me').then(async (r) => { const next = r.ok ? await r.json() : null; if (live) setMe(next); }).catch(() => { if (live) setMe((old) => old ?? null); });
    check(); window.addEventListener('auth', check);
    return () => { live = false; window.removeEventListener('auth', check); };
  }, [pathname]);

  if (me === undefined) return <main className="section"><Skeleton rows={5} /></main>;
  if (!me) return pathname === '/admin/login' ? <Outlet /> : <Navigate to="/admin/login" replace />;
  const ok = allowed(pageRule(pathname, search), me);
  return <AdminContext.Provider value={me}><div className="adm">
    <Sidebar me={me} />
    <div className="adm-main admin-ui">
      <Breadcrumb pathname={pathname} search={search} />
      <React.Suspense fallback={<main className="section"><Skeleton rows={5} /></main>}>{ok ? <Outlet /> : <Forbidden />}</React.Suspense>
    </div>
  </div></AdminContext.Provider>;
}

const content = { story: ['Content Management', 'Stories'], achievement: ['Content Management', 'Achievements'], event: ['Events'] };
function Breadcrumb({ pathname, search }) {
  if (pathname === '/admin/login') return null;
  const trail = {
    '/admin/analytics': ['Analytics'], '/admin/alumni': ['Alumni Management', 'Alumni Directory'], '/admin/import': ['Alumni Management', 'Import / Export'],
    '/admin/content': content[new URLSearchParams(search).get('type')] ?? ['Content Management'], '/admin/team': ['Administration', 'Team and Settings'], '/admin/password': ['Administration', 'Change Password'],
  }[pathname];
  const items = trail ? trail.map((t) => [t]) : [['Alumni Management'], ['Alumni Directory', '/admin/alumni'], ['Profile']];
  return <Crumbs items={[['Dashboard', '/admin/login'], ...items]} />;
}
