import PasswordField from './Password.jsx';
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
import './feedback.js';
import './styles.css';
import './home.css';
import './ui.css';
import './polish.css';
import './system.css';
import './achievements.css';
import './content.css';
import Stories from './Stories.jsx';
import Achievements from './Achievements.jsx';
import States from './States.jsx';
import { PostPage } from './Posts.jsx';
import { DeptSelect } from './Extras.jsx';
import { Forgot, Reset, Verify } from './More.jsx';
import AdminLayout from './admin/AdminLayout.jsx';
import { Crumbs, Empty, Skeleton , AnnouncementBar, Button, Field, DegreeBadge, degrees } from './ui.jsx';
import { limits, validateRegistration } from './lib/registration.js';
// Admin screens are downloaded only when an administrator opens them.
const Dashboard = React.lazy(() => import('./Dashboard.jsx'));
const Transfer = React.lazy(() => import('./Transfer.jsx'));
const Team = React.lazy(() => import('./Team.jsx'));
const Records = React.lazy(() => import('./Records.jsx').then((m) => ({ default: m.Records })));
const Password = React.lazy(() => import('./Records.jsx').then((m) => ({ default: m.Password })));
const Editor = React.lazy(() => import('./Posts.jsx').then((m) => ({ default: m.Editor })));
const Analytics = React.lazy(() => import('./Extras.jsx').then((m) => ({ default: m.Analytics })));
const AlumniDetail = React.lazy(() => import('./AlumniDetail.jsx').then((m) => ({ default: m.AlumniDetail })));
const AlumniMap = React.lazy(() => import('./Map.jsx'));

let signedCache = false;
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
  return <><a className="skip" href="#content">Skip to content</a><AnnouncementBar text={site.announcement} email={site.supportEmail} /><div className="shell-head"><header className={`topbar ${pathname === '/' ? 'over' : ''}`}><Link className="brand" to="/"><img src="/logos/juit.png" alt="Jaypee University of Information Technology" width="64" height="63" /><img src="/logos/jac.png" alt="JUIT Alumni" width="64" height="63" className="jac" />{/* Temporary: no genuine JUIT Beyond mark exists in the assets yet. Replace with the official file. */}<b>JUIT <span>BEYOND</span></b></Link><button ref={burger} type="button" className="burger" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}><span /><span /><span /></button><nav id="nav" aria-label="Main" className={open ? 'open' : ''} onClick={(e) => e.target.closest('a') && setOpen(false)}><NavLink to="/alumni">Explore alumni</NavLink><NavLink to="/stories">Stories</NavLink><NavLink to="/achievements">Achievements</NavLink><NavLink to="/events">Events</NavLink><NavLink to="/batches">Batches</NavLink><NavLink to="/map">Where they are</NavLink><NavLink className="cta" to="/register">Register</NavLink><NavLink className="quiet" to="/admin/login">{signed ? 'Dashboard' : 'Admin login'}</NavLink></nav></header></div><div id="content">{children}</div><Footer /></>;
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
  const [rows, setRows] = useState(null), [error, setError] = useState(''), [more, setMore] = useState(false), [loading, setLoading] = useState(true);
  // Filters live in the address bar, so a search can be bookmarked, shared and returned to.
  const get = (k) => params.get(k) ?? (k === 'batch' ? year : '') ?? '';
  const filters = Object.fromEntries(['q', 'batch', 'place', 'designation', 'company', 'department', 'degree', 'sort', 'city', 'country'].map((k) => [k, get(k) || '']));
  const filterKey = new URLSearchParams(filters).toString() + (year ?? '');
  const [at, setAt] = useState({ key: filterKey, page: 1 });
  const page = at.key === filterKey ? at.page : 1;
  const setPage = (n) => setAt({ key: filterKey, page: n });
  const change = (k, v) => { const next = { ...filters, [k]: v }; setParams(Object.fromEntries(Object.entries(next).filter(([key, x]) => x || (key === 'batch' && year))), { replace: true }); };
  const query = new URLSearchParams({ ...filters, page }).toString();
  useEffect(() => {
    let live = true; setLoading(true);
    api(`/public/alumni?${query}`).then((r) => {
      if (!live) return;
      // Records can disappear while someone is browsing: step back rather than show an empty page.
      if (!r.data.length && page > 1) return setPage(page - 1);
      setRows(r.data); setMore(r.pagination?.hasMore ?? r.data.length === 12); setError(''); setLoading(false);
    }).catch((e) => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [query]);
  const box = (k, label) => <input aria-label={label} placeholder={label} value={filters[k]} onChange={(e) => change(k, e.target.value)} />;
  const clear = () => { setPage(1); setParams(year ? { batch: '' } : {}, { replace: true }); };
  return <Shell><main className="section">{year && <Crumbs items={[['Home', '/'], ['Batches', '/batches'], [`Batch ${year}`]]} />}<h1 className="page-title">{year ? `Batch ${year}` : 'Alumni Directory'}</h1><p>Fill in any one filter or combine several. Part of a word is enough.</p>
    {(filters.city || filters.country) && <p>Showing alumni in <b>{filters.city || filters.country}</b>. Use Clear filters to see everyone.</p>}
    <div className="fields">{box('q', 'Name or skill')}{box('batch', 'Batch year')}{box('place', 'City or country')}{box('designation', 'Designation')}{box('company', 'Company')}<DeptSelect value={filters.department} onChange={(e) => change('department', e.target.value)} /><select aria-label="JUIT degree" value={filters.degree} onChange={(e) => change('degree', e.target.value)}><option value="">All degrees</option>{degrees.slice(0, 3).map((d) => <option key={d}>{d}</option>)}</select><select aria-label="Sort" value={filters.sort || 'name'} onChange={(e) => change('sort', e.target.value)}><option value="name">Sort by name</option><option value="newest">Newest batch</option></select><button className="button" onClick={clear}>Clear filters</button></div>
    {error ? <p role="alert">{error}</p> : !rows ? <Skeleton rows={4} label="Loading alumni" /> : !rows.length && <Empty title="No matching alumni." text="Try fewer or different filters."><button className="button" onClick={clear}>Clear filters</button></Empty>}
    <div className="gallery">{rows?.map((a) => <article className="entry" key={a.id}><span className="year">{a.graduation_year}</span><div><h3><Link to={`/alumni/${a.slug}`}>{a.full_name}</Link></h3><DegreeBadge value={a.juit_degree_level} />{[a.designation, a.company, [a.city, a.country].filter(Boolean).join(', ')].some(Boolean) && <dl>{[['Role', a.designation], ['Company', a.company], ['Lives in', [a.city, a.country].filter(Boolean).join(', ')], ['Studied further', a.higher_education]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{a.linkedin_url?.startsWith('https://') && <a href={a.linkedin_url} target="_blank" rel="noreferrer">LinkedIn profile</a>}</div></article>)}</div>
    <div className="actions"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page}</span><Button disabled={loading || !more} onClick={() => setPage(page + 1)}>Next</Button></div></main></Shell>;
}
function Batches() {
  const [rows, setRows] = useState(null), [error, setError] = useState('');
  useEffect(() => { api('/public/batches').then((r) => setRows(r.data)).catch((e) => setError(e.message)); }, []);
  return <Shell><main className="section"><h1 className="page-title">Batches</h1>{error ? <p role="alert">{error}</p> : !rows ? <Skeleton label="Loading batches" /> : !rows.length && <Empty title="No published batches yet." text="Batches appear once profiles are published."><Link className="button" to="/register">Register as an alumnus</Link></Empty>}<ul className="batches">{rows && [...rows].sort((a, b) => b.year - a.year).map((b) => <li key={b.year}><Link to={`/batches/${b.year}`}><small>Batch of</small><strong>{b.year}</strong><span>{b.count} {Number(b.count) === 1 ? 'alumnus' : 'alumni'} →</span></Link></li>)}</ul></main></Shell>;
}
function Profile() {
  const { slug } = useParams(); const [result, setResult] = useState({});
  useEffect(() => {
    let live = true;
    api(`/public/alumni?slug=${encodeURIComponent(slug)}`).then((r) => live && setResult({ slug, a: r.data[0] || null })).catch((e) => live && setResult({ slug, error: e.message }));
    return () => { live = false; };
  }, [slug]);
  // An answer for any other slug is stale: never render it, and never redirect because of it.
  const current = result.slug === slug ? result : null, a = current?.a;
  // The server answers an old address with the record's new slug.
  if (a && a.slug !== slug) return <Navigate to={`/alumni/${a.slug}`} replace />;
  return <Shell><main className="section login">{a && <Crumbs items={[['Home', '/'], ['Alumni Directory', '/alumni'], [a.full_name]]} />}{!current ? <Skeleton rows={5} label="Loading profile" /> : current.error ? <p role="alert">{current.error}</p> : !a ? <Empty title="Profile not found." text="It may have been removed or is not public."><Link className="button" to="/alumni">Explore alumni</Link></Empty> : <ProfileView key={a.slug} a={a} />}</main></Shell>;
}
function Register({ update = false }) {
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [errors, setErrors] = useState({});
  const journey = useLocation().hash === '#journey';
  const data = (form) => { const d = Object.fromEntries(new FormData(form)); d.publicProfileConsent = d.publicProfileConsent === 'on'; return d; };
  // After a first attempt, messages clear as the person corrects them.
  const recheck = (e) => { if (Object.keys(errors).length) setErrors(validateRegistration(data(e.currentTarget))); };
  async function submit(e) {
    e.preventDefault(); const form = e.currentTarget, d = data(form), found = validateRegistration(d);
    setErrors(found); setMessage('');
    const first = Object.keys(found)[0];
    if (first) { form.elements[first]?.focus(); return; }
    if (!d.departmentId) delete d.departmentId; setBusy(true);
    try { await api(update ? '/public/profile-updates' : '/public/submissions', { ...d, ...(update ? await selfServiceData(form) : {}), graduationYear: Number(d.graduationYear) }); form.reset(); setMessage(update ? 'Sent. If that email is on file, an admin will review your changes.' : 'Sent. Check your email to verify it. An admin will review your profile.'); } catch (err) { setMessage(err.message); }
    setBusy(false);
  }
  const problem = (n) => errors[n] && <small className="field-error" id={`${n}-error`} role="alert">{errors[n]}</small>;
  const invalid = (n) => ({ 'aria-invalid': errors[n] ? true : undefined, 'aria-describedby': errors[n] ? `${n}-error` : undefined });
  const need = (required) => update && <em className="req">{required ? 'Required' : 'Optional'}</em>;
  const field = (n, label, props = {}) => <label key={n}><span>{label}{need(props.required)}</span><input name={n} maxLength={limits[n]} {...invalid(n)} {...props} />{problem(n)}</label>;
  const biography = <label><span>Short biography{need(false)}</span><textarea name="biography" rows={5} maxLength={limits.biography} {...invalid('biography')} />{problem('biography')}</label>;
  const title = !update ? 'Alumni Registration' : journey ? 'Share Your Journey' : 'Update Your Profile';
  const named = (n, label) => field(n, label);
  const basics = [field('fullName', 'Full name', { required: true, autoComplete: 'name' }), field('email', 'Email', { required: true, type: 'email', autoComplete: 'email' })];
  const batch = field('graduationYear', 'Pass-out batch (year)', { required: true, type: 'number', min: 1960, max: 2100 });
  const work = [['city', 'City'], ['country', 'Country'], ['designation', 'Designation'], ['company', 'Company name']];
  const links = [['higherEducation', 'Higher studies'], ['linkedinUrl', 'LinkedIn link (https://…)']];
  const section = (heading, children) => <fieldset className="fsec"><legend>{heading}</legend>{children}</fieldset>;
  return <Shell><Frame auth flip plain={update}><h1 className="page-title">{title}</h1>{update ? <p>{journey && 'Tell us where you have been since JUIT. An admin reviews it before it appears. '}Use the email we have for you. Blank fields stay as they are.</p> : <Link to="/profile-update">Already listed? Update your profile</Link>}{update && <p><Link to="/withdraw-consent">Remove my profile from the public site</Link></p>}<form className="fields" noValidate onSubmit={submit} onChange={recheck}>
    {update ? <>
      {section('Personal information', basics)}
      {section('Academic information', <>{batch}<DeptSelect name="departmentId" />{named(...links[0])}</>)}
      {section('Professional journey', [...work, links[1]].map(([n, label]) => field(n, label)))}
      {section('Career timeline', <SelfService errors={errors} />)}
      {section('Additional information', biography)}
    </> : <>{basics}{batch}
    {[...work, ...links].map(([n, label]) => field(n, label))}
    <DeptSelect name="departmentId" /></>}<label><span><input type="checkbox" name="publicProfileConsent" required {...invalid('publicProfileConsent')} /> {update ? 'These are my details, and I consent to them being shown on my profile once approved' : 'Show my name, batch, designation, company, city, country, higher studies and LinkedIn publicly once approved. My email stays private.'}</span>{problem('publicProfileConsent')}</label><button className="button primary" disabled={busy}>Send for review</button></form><p role="status">{message}</p></Frame></Shell>;
}
// Every request to our API carries the header the server checks on writes.
const nativeFetch = window.fetch.bind(window);
window.fetch = (url, options = {}) => String(url).startsWith('/api') ? nativeFetch(url, { ...options, headers: { ...options.headers, 'X-Requested-With': 'fetch' } }) : nativeFetch(url, options);
function Withdraw() {
  const token = window.location.hash.slice(1), [message, setMessage] = useState('');
  const send = (path, body) => api(path, body).then(() => setMessage(token ? 'Your profile has been removed from the public site.' : 'If that email is on file, we have sent a confirmation link.')).catch((e) => setMessage(e.message));
  return <Shell><Frame auth><h1 className="page-title">Remove my profile</h1>
    {token ? <button className="button primary" onClick={() => send('/public/withdraw-confirm', { token })}>Confirm removal</button> : <form className="fields" onSubmit={(e) => { e.preventDefault(); send('/public/withdraw-request', { email: new FormData(e.currentTarget).get('email') }); }}><Field label="Email on file" name="email" type="email" required /><Button primary>Send confirmation link</Button></form>}
    <p role="status">{message}</p></Frame></Shell>;
}
function Admin() {
  const [data, setData] = useState(), [message, setMessage] = useState('');
  const [pg, setPg] = useState({ sp: 1, dp: 1 });
  const load = () => api(`/admin/overview?sp=${pg.sp}&dp=${pg.dp}`).then(setData).catch((e) => { setData(null); if (e.status !== 401) setMessage(e.message); });
  useEffect(() => { load(); }, [pg]);
  const act = async (path, body = {}) => { try { setMessage(''); await api('/admin' + path, body); await load(); window.dispatchEvent(new Event('auth')); } catch (e) { setMessage(e.message); } };
  if (data) return <Dashboard pg={pg} setPg={setPg} data={data} act={act} message={message} />;
  return <Frame auth><h1 className="page-title">Admin Sign In</h1><p role="status">{message}</p>
    {data === undefined ? <Skeleton label="Checking your session" /> : <form className="fields" onSubmit={(e) => { e.preventDefault(); act('/login', Object.fromEntries(new FormData(e.currentTarget))); }}><input name="email" type="email" aria-label="Email" placeholder="Email" required /><PasswordField name="password" aria-label="Password" placeholder="Password" autoComplete="current-password" required /><button className="button primary">Sign in</button><Link to="/forgot-password">Forgot password?</Link></form>}</Frame>;
}
function Frame({ auth, flip, plain, children }) {
  if (plain) return <main id="journey" className="journey-page"><div className="auth-card">{children}</div></main>;
  if (!auth) return <main className="section login">{children}</main>;
  return <main className={`auth-page ${flip ? 'flip' : ''}`}><div className="auth-art"><img src="/images/campus-art.webp" alt="Watercolour painting of the JUIT campus" /></div><div className="auth-card">{children}</div></main>;
}
function NotFound() { return <Shell><main className="section login"><h1 className="page-title">Page not found.</h1><Link className="button" to="/">Go to homepage</Link></main></Shell>; }
const AdminPage = ({ title, children }) => <main className="section login"><h1 className="page-title">{title}</h1>{children}</main>;
function ContentPage() {
  const type = useSearchParams()[0].get('type');
  return <AdminPage title={{ story: 'Stories', achievement: 'Achievements', event: 'Events' }[type] ?? 'Content'}><Editor key={type ?? 'all'} type={type}/></AdminPage>;
}
function App() { return <BrowserRouter><Routes><Route path="/" element={<Home/>}/><Route path="/departments" element={<Shell><Departments/></Shell>}/>{Object.keys(info).map((k) => <Route key={k} path={`/${k}`} element={<Shell><Info page={k}/></Shell>}/>)}<Route path="/withdraw-consent" element={<Withdraw/>}/><Route path="/alumni" element={<Alumni key="all"/>}/><Route path="/alumni/:slug" element={<Profile/>}/><Route path="/map" element={<Shell><main className="atlas"><React.Suspense fallback={<Skeleton rows={6} label="Loading map" />}><AlumniMap/></React.Suspense><States/></main></Shell>}/><Route path="/profile-update" element={<Register key="update" update/>}/><Route path="/register" element={<Register/>}/><Route path="/stories" element={<Shell><Stories/></Shell>}/><Route path="/achievements" element={<Shell><Achievements/></Shell>}/><Route path="/events" element={<Shell><main className="page"><header className="page-head"><h1>Events &amp; Gatherings</h1><p>Reunions, talks and meet-ups that bring JUIT back together.</p></header><EventList/></main></Shell>}/><Route path="/events/:slug" element={<Shell><main className="page"><PostPage/></main></Shell>}/><Route path="/achievements/:slug" element={<Shell><main className="section login"><PostPage/></main></Shell>}/><Route path="/stories/:slug" element={<Shell><main className="section login"><PostPage/></main></Shell>}/><Route path="/batches" element={<Batches/>}/><Route path="/batches/:year" element={<Alumni key="batch"/>}/><Route path="/forgot-password" element={<Shell><Frame auth><h1 className="page-title">Forgot Password</h1><Forgot/><Link to="/admin/login">Admin sign in</Link></Frame></Shell>}/><Route path="/reset-password" element={<Shell><Frame auth><h1 className="page-title">New Password</h1><Reset/><Link to="/admin/login">Admin sign in</Link></Frame></Shell>}/><Route path="/verify-email" element={<Shell><Frame auth><h1 className="page-title">Verify Email</h1><Verify/></Frame></Shell>}/><Route element={<Shell><AdminLayout/></Shell>}><Route path="/admin/login" element={<Admin/>}/><Route path="/admin/alumni" element={<AdminPage title="Alumni Records"><Records/></AdminPage>}/><Route path="/admin/alumni/:id" element={<main className="section"><AlumniDetail/></main>}/><Route path="/admin/analytics" element={<AdminPage title="Analytics"><Analytics/></AdminPage>}/><Route path="/admin/import" element={<AdminPage title="Import and Export"><Transfer/></AdminPage>}/><Route path="/admin/content" element={<ContentPage/>}/><Route path="/admin/team" element={<AdminPage title="Team"><Team/></AdminPage>}/><Route path="/admin/password" element={<AdminPage title="Change Password"><Password/></AdminPage>}/></Route><Route path="*" element={<NotFound/>}/></Routes></BrowserRouter>; }

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
