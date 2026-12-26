import PasswordField from './Password.jsx';
import { AlumniDetail } from './AlumniDetail.jsx';
import EventList from './Events.jsx';
import { HomeSections, Footer, Departments, Info, info } from './Home.jsx';
import { ProfileView, SelfService, selfServiceData } from './Profile.jsx';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/700-italic.css';
import '@fontsource/bebas-neue';
import '@fontsource/playfair-display/400-italic.css';
import './styles.css';
import './home.css';
import './ui.css';
import States from './States.jsx';
import { PostList, PostPage, Editor } from './Posts.jsx';
import { Records, Password } from './Records.jsx';
import { DeptSelect, Analytics } from './Extras.jsx';
import { Forgot, Reset, Verify } from './More.jsx';
import Dashboard from './Dashboard.jsx';
import Transfer from './Transfer.jsx';
import Team from './Team.jsx';
const AlumniMap = React.lazy(() => import('./Map.jsx'));

let signedCache = false;
const NavSlot = React.createContext(null);
function Shell({ children }) {
  const [signed, setSigned] = useState(signedCache);
  const { pathname, hash } = useLocation();
  const [site, setSite] = useState({});
  const [open, setOpen] = useState(false);
  const burger = React.useRef(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); burger.current.focus(); } };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [open]);
  useEffect(() => { setOpen(false); const page = pathname.split('/')[1]; document.title = page ? `${page[0].toUpperCase()}${page.slice(1).replace(/-/g, ' ')} | JUIT Beyond` : 'JUIT Beyond | The journey never graduates'; }, [pathname]);
  useEffect(() => { fetch('/api/v1/public/site').then((r) => r.ok ? r.json() : {}).then(setSite).catch(() => {}); }, [pathname]);
  useEffect(() => {
    const check = () => fetch('/api/v1/admin/me').then((r) => { signedCache = r.ok; setSigned(r.ok); }).catch(() => {});
    check(); window.addEventListener('auth', check);
    return () => window.removeEventListener('auth', check);
  }, [pathname]);
  const navType = useNavigationType();
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView(); else if (navType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return <><a className="skip" href="#content">Skip to content</a><header className={`topbar ${pathname === '/' ? 'over' : ''}`}><Link className="brand" to="/"><img src="/logos/juit.png" alt="Jaypee University of Information Technology" width="64" height="63" /><img src="/logos/jac.png" alt="JUIT Alumni" width="64" height="63" style={{ objectFit: 'contain' }} />{/* Temporary: no genuine JUIT Beyond mark exists in the assets yet. Replace with the official file. */}<b>JUIT <span>BEYOND</span></b></Link><button ref={burger} type="button" className="burger" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}><span /><span /><span /></button><nav id="nav" aria-label="Main" className={open ? 'open' : ''} onClick={(e) => e.target.closest('a') && setOpen(false)}><NavLink to="/alumni">Explore alumni</NavLink><NavLink to="/stories">Stories</NavLink><NavLink to="/achievements">Achievements</NavLink><NavLink to="/events">Events</NavLink><NavLink to="/batches">Batches</NavLink><NavLink to="/map">Where they are</NavLink><NavLink className="cta" to="/register">Register</NavLink><NavLink className="quiet" to="/admin/login">{signed ? 'Dashboard' : 'Admin login'}</NavLink></nav></header><NavSlot.Consumer>{(nav) => nav && <div className="admin-ui">{nav}</div>}</NavSlot.Consumer><div id="content">{site.announcement && <p className="section" role="status">{site.announcement}{site.supportEmail && <> · <a href={`mailto:${site.supportEmail}`}>Contact us</a></>}</p>}{children}</div><Footer /></>;
}
const Home = () => <Shell><HomeSections /></Shell>;
async function api(path, body) {
  const res = await fetch('/api/v1' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || (res.status === 422 ? 'Check the form fields and try again.' : 'Could not reach the server. Try again.')), { status: res.status });
  return data;
}
function Alumni() {
  const [params, setParams] = useSearchParams(); const { year } = useParams();
  const [page, setPage] = useState(1), [rows, setRows] = useState(null), [error, setError] = useState('');
  // Filters live in the address bar, so a search can be bookmarked, shared and returned to.
  const get = (k) => params.get(k) ?? (k === 'batch' ? year : '') ?? '';
  const filters = Object.fromEntries(['q', 'batch', 'place', 'designation', 'company', 'department', 'sort', 'city', 'country'].map((k) => [k, get(k) || '']));
  const change = (k, v) => { const next = { ...filters, [k]: v }; setPage(1); setParams(Object.fromEntries(Object.entries(next).filter(([key, x]) => x || (key === 'batch' && year))), { replace: true }); };
  const query = new URLSearchParams({ ...filters, page }).toString();
  useEffect(() => {
    let live = true;
    api(`/public/alumni?${query}`).then((r) => { if (live) { setRows(r.data); setError(''); } }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [query]);
  const box = (k, label) => <input aria-label={label} placeholder={label} value={filters[k]} onChange={(e) => change(k, e.target.value)} />;
  return <Shell><main className="section"><h1 className="page-title">{year ? `Batch ${year}` : 'Alumni Directory'}</h1><p>Fill in any one filter or combine several. Part of a word is enough.</p>
    {(filters.city || filters.country) && <p>Showing alumni in <b>{filters.city || filters.country}</b>. Use Clear filters to see everyone.</p>}
    <div className="fields">{box('q', 'Name or skill')}{box('batch', 'Batch year')}{box('place', 'City or country')}{box('designation', 'Designation')}{box('company', 'Company')}<DeptSelect value={filters.department} onChange={(e) => change('department', e.target.value)} /><select aria-label="Sort" value={filters.sort || 'name'} onChange={(e) => change('sort', e.target.value)}><option value="name">Sort by name</option><option value="newest">Newest batch</option></select><button className="button" onClick={() => { setPage(1); setParams(year ? { batch: '' } : {}, { replace: true }); }}>Clear filters</button></div>
    {error ? <p role="alert">{error}</p> : !rows ? <p>Loading…</p> : !rows.length && <p>No matching alumni.</p>}
    <div className="gallery">{rows?.map((a) => <article className="entry" key={a.id}><span className="year">{a.graduation_year}</span><div><h3><Link to={`/alumni/${a.slug}`}>{a.full_name}</Link></h3>{[a.designation, a.company, [a.city, a.country].filter(Boolean).join(', ')].some(Boolean) && <dl>{[['Role', a.designation], ['Company', a.company], ['Lives in', [a.city, a.country].filter(Boolean).join(', ')], ['Studied further', a.higher_education]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{a.linkedin_url?.startsWith('https://') && <a href={a.linkedin_url} target="_blank" rel="noreferrer">LinkedIn profile</a>}</div></article>)}</div>
    <div className="actions"><button className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><button className="button" disabled={(rows?.length ?? 0) < 12} onClick={() => setPage(page + 1)}>Next</button></div></main></Shell>;
}
function Batches() {
  const [rows, setRows] = useState(null), [error, setError] = useState('');
  useEffect(() => { api('/public/batches').then((r) => setRows(r.data)).catch((e) => setError(e.message)); }, []);
  return <Shell><main className="section"><h1 className="page-title">Batches</h1>{error || (!rows ? <p>Loading…</p> : !rows.length && <p>No published batches yet.</p>)}<ul className="batches">{rows && [...rows].sort((a, b) => b.year - a.year).map((b) => <li key={b.year}><Link to={`/batches/${b.year}`}><small>Batch of</small><strong>{b.year}</strong><span>{b.count} {Number(b.count) === 1 ? 'alumnus' : 'alumni'} →</span></Link></li>)}</ul></main></Shell>;
}
function Profile() {
  const { slug } = useParams(); const [a, setA] = useState(), [error, setError] = useState('');
  useEffect(() => { api(`/public/alumni?slug=${encodeURIComponent(slug)}`).then((r) => setA(r.data[0] || null)).catch((e) => setError(e.message)); }, [slug]);
  if (a && a.slug !== slug) return <Navigate to={`/alumni/${a.slug}`} replace />;
  return <Shell><main className="section login">{error || (a === undefined ? 'Loading…' : !a ? 'Profile not found.' : <ProfileView a={a} />)}</main></Shell>;
}
function Register({ update = false }) {
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); const form = e.currentTarget, d = Object.fromEntries(new FormData(form)); if (!d.departmentId) delete d.departmentId; setBusy(true);
    try { await api(update ? '/public/profile-updates' : '/public/submissions', { ...d, ...(update ? await selfServiceData(form) : {}), graduationYear: Number(d.graduationYear), publicProfileConsent: d.publicProfileConsent === 'on' }); form.reset(); setMessage(update ? 'Sent. If that email is on file, an admin will review your changes.' : 'Sent. Check your email to verify it. An admin will review your profile.'); } catch (err) { setMessage(err.message); }
    setBusy(false);
  }
  return <Shell><Frame auth flip><h1 className="page-title">{update ? 'Update Your Profile' : 'Alumni Registration'}</h1>{update ? <p>Use the email we have for you. Blank fields stay as they are.</p> : <Link to="/profile-update">Already listed? Update your profile</Link>}{update && <p><Link to="/withdraw-consent">Remove my profile from the public site</Link></p>}<form className="fields" onSubmit={submit}>
    {[['fullName', 'Full name'], ['email', 'Email'], ['graduationYear', 'Pass-out batch (year)'], ['city', 'City'], ['country', 'Country'], ['designation', 'Designation'], ['company', 'Company name']].concat([['higherEducation', 'Higher studies'], ['linkedinUrl', 'LinkedIn link (https://…)']], update ? [['biography', 'Short biography']] : []).map(([n, label], i) => <label key={n}>{label}<input name={n} required={i < 3} type={n === 'email' ? 'email' : n === 'graduationYear' ? 'number' : 'text'} min={i === 2 ? 1960 : undefined} max={i === 2 ? 2100 : undefined} minLength={i === 0 ? 2 : undefined} maxLength={n === 'biography' ? 3000 : i === 0 ? 160 : 300} /></label>)}
    {update && <SelfService />}<DeptSelect name="departmentId" /><label><span><input type="checkbox" name="publicProfileConsent" required /> {update ? 'These are my details, and I consent to them being shown on my profile once approved' : 'Show my name, batch, designation, company, city, country, higher studies and LinkedIn publicly once approved. My email stays private.'}</span></label><button className="button primary" disabled={busy}>Send for review</button></form><p role="status">{message}</p></Frame></Shell>;
}
// Every request to our API carries the header the server checks on writes.
const nativeFetch = window.fetch.bind(window);
window.fetch = (url, options = {}) => String(url).startsWith('/api') ? nativeFetch(url, { ...options, headers: { ...options.headers, 'X-Requested-With': 'fetch' } }) : nativeFetch(url, options);
function Withdraw() {
  const token = window.location.hash.slice(1), [message, setMessage] = useState('');
  const send = (path, body) => api(path, body).then(() => setMessage(token ? 'Your profile has been removed from the public site.' : 'If that email is on file, we have sent a confirmation link.')).catch((e) => setMessage(e.message));
  return <Shell><Frame auth><h1 className="page-title">Remove my profile</h1>
    {token ? <button className="button primary" onClick={() => send('/public/withdraw-confirm', { token })}>Confirm removal</button> : <form className="fields" onSubmit={(e) => { e.preventDefault(); send('/public/withdraw-request', { email: new FormData(e.currentTarget).get('email') }); }}><label>Email on file<input name="email" type="email" required /></label><button className="button primary">Send confirmation link</button></form>}
    <p role="status">{message}</p></Frame></Shell>;
}
function Guard({ children }) {
  const [ok, setOk] = useState(null);
  const path = window.location.pathname.replace(/\/[0-9a-f-]{36}$/i, '');
  const [me, setMe] = useState();
  const needs = { '/admin/alumni': ['alumni.read'], '/admin/analytics': ['alumni.read'], '/admin/import': ['alumni.import'], '/admin/content': ['stories.manage', 'events.manage'] }[path];
  const [denied, setDenied] = useState(false);
  useEffect(() => { setOk(null); fetch('/api/v1/admin/me').then(async (r) => { const me = r.ok ? await r.json() : null; setMe(me); setDenied(Boolean(me) && ((needs && !needs.some((c) => me.can.includes(c))) || (path === '/admin/team' && !me.isSuper))); setOk(r.ok); }).catch(() => setOk(false)); }, [path]);
  if (ok && denied) return <Navigate to="/admin/login" replace />;
  return ok && me ? <NavSlot.Provider value={<nav className="adminnav" aria-label="Admin">{[['/admin/login', 'Dashboard'], ['/admin/alumni', 'Alumni', 'alumni.read'], ['/admin/content', 'Content and events', 'stories.manage'], ['/admin/import', 'Import', 'alumni.import'], ['/admin/analytics', 'Analytics', 'alumni.read'], ['/admin/team', 'Team', 'super'], ['/admin/password', 'Password']].filter(([, , c]) => !c || (c === 'super' ? me.isSuper : me.can.includes(c))).map(([to, label]) => <NavLink key={to} to={to} end={to === '/admin/login'}>{label}</NavLink>)}</nav>}><div className="admin-ui">{children}</div></NavSlot.Provider> : ok === null ? <p className="section">Loading…</p> : ok ? children : <Navigate to="/admin/login" replace />;
}
function Admin() {
  const [data, setData] = useState(), [message, setMessage] = useState('');
  const [pg, setPg] = useState({ sp: 1, dp: 1 });
  const load = () => api(`/admin/overview?sp=${pg.sp}&dp=${pg.dp}`).then(setData).catch((e) => { setData(null); if (e.status !== 401) setMessage(e.message); });
  useEffect(() => { load(); }, [pg]);
  const act = async (path, body = {}) => { try { setMessage(''); await api('/admin' + path, body); await load(); window.dispatchEvent(new Event('auth')); } catch (e) { setMessage(e.message); } };
  if (data) return <Shell><Dashboard pg={pg} setPg={setPg} data={data} act={act} message={message} /></Shell>;
  return <Shell><Frame auth><h1 className="page-title">Admin Sign In</h1><p role="status">{message}</p>
    {data === undefined ? <p>Loading…</p> : <form className="fields" onSubmit={(e) => { e.preventDefault(); act('/login', Object.fromEntries(new FormData(e.currentTarget))); }}><input name="email" type="email" aria-label="Email" placeholder="Email" required /><PasswordField name="password" aria-label="Password" placeholder="Password" autoComplete="current-password" required /><button className="button primary">Sign in</button><Link to="/forgot-password">Forgot password?</Link></form>}</Frame></Shell>;
}
function Frame({ auth, flip, children }) {
  if (!auth) return <main className="section login">{children}</main>;
  return <main className={`auth-page ${flip ? 'flip' : ''}`}><div className="auth-art"><img src="/images/campus-art.webp" alt="Watercolour painting of the JUIT campus" /></div><div className="auth-card">{children}</div></main>;
}
function NotFound() { return <Shell><main className="section login"><h1 className="page-title">Page not found.</h1><Link className="button" to="/">Go to homepage</Link></main></Shell>; }
function App() { return <BrowserRouter><Routes><Route path="/" element={<Home/>}/><Route path="/admin/alumni/:id" element={<Guard><Shell><main className="section"><AlumniDetail /></main></Shell></Guard>}/><Route path="/departments" element={<Shell><Departments/></Shell>}/>{Object.keys(info).map((k) => <Route key={k} path={`/${k}`} element={<Shell><Info page={k}/></Shell>}/>)}<Route path="/withdraw-consent" element={<Withdraw/>}/><Route path="/alumni" element={<Alumni key="all"/>}/><Route path="/alumni/:slug" element={<Profile/>}/><Route path="/map" element={<Shell><main className="atlas"><React.Suspense fallback={<p>Loading map…</p>}><AlumniMap/></React.Suspense><States/></main></Shell>}/><Route path="/profile-update" element={<Register key="update" update/>}/><Route path="/register" element={<Register/>}/><Route path="/admin/team" element={<Guard><Shell><main className="section login"><h1 className="page-title">Team</h1><Link to="/admin/login">Back to admin</Link><Team/></main></Shell></Guard>}/><Route path="/stories" element={<Shell><main className="page"><header className="page-head"><h1>Stories</h1><p>Journeys, memories and turning points from the JUIT community.</p></header><PostList kind="story"/></main></Shell>}/><Route path="/achievements" element={<Shell><main className="page"><header className="page-head"><h1>Achievements</h1><p>Milestones reached by people who started out in Waknaghat.</p></header><PostList kind="achievement"/></main></Shell>}/><Route path="/events" element={<Shell><main className="page"><header className="page-head"><h1>Events &amp; Gatherings</h1><p>Reunions, talks and meet-ups that bring JUIT back together.</p></header><EventList/></main></Shell>}/><Route path="/events/:slug" element={<Shell><main className="page"><PostPage/></main></Shell>}/><Route path="/stories/:slug" element={<Shell><main className="section login"><PostPage/></main></Shell>}/><Route path="/admin/content" element={<Guard><Shell><main className="section login"><h1 className="page-title">Content</h1><Editor/></main></Shell></Guard>}/><Route path="/admin/alumni" element={<Guard><Shell><main className="section login"><h1 className="page-title">Alumni Records</h1><Link to="/admin/login">Back to admin</Link><Records/></main></Shell></Guard>}/><Route path="/admin/password" element={<Guard><Shell><main className="section login"><h1 className="page-title">Change Password</h1><Link to="/admin/login">Back to admin</Link><Password/></main></Shell></Guard>}/><Route path="/admin/import" element={<Guard><Shell><main className="section login"><h1 className="page-title">Import Records</h1><Link to="/admin/login">Back to admin</Link><Transfer/></main></Shell></Guard>}/><Route path="/batches" element={<Batches/>}/><Route path="/batches/:year" element={<Alumni key="batch"/>}/><Route path="/admin/analytics" element={<Guard><Shell><main className="section login"><h1 className="page-title">Analytics</h1><Link to="/admin/login">Back to admin</Link><Analytics/></main></Shell></Guard>}/><Route path="/forgot-password" element={<Shell><Frame auth><h1 className="page-title">Forgot Password</h1><Forgot/><Link to="/admin/login">Admin sign in</Link></Frame></Shell>}/><Route path="/reset-password" element={<Shell><Frame auth><h1 className="page-title">New Password</h1><Reset/><Link to="/admin/login">Admin sign in</Link></Frame></Shell>}/><Route path="/verify-email" element={<Shell><Frame auth><h1 className="page-title">Verify Email</h1><Verify/></Frame></Shell>}/><Route path="/admin/login" element={<Admin/>}/><Route path="*" element={<NotFound/>}/></Routes></BrowserRouter>; }

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
