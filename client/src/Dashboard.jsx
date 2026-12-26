import { Pager } from './More.jsx';
import { ContactReveal } from './ContactField.jsx';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge, confirmAction } from './ui.jsx';
export default function Dashboard({ data, act, message, pg, setPg }) {
  const [range, setRange] = useState({ from: '', to: '' }), [stats, setStats] = useState({});
  useEffect(() => { fetch(`/api/v1/admin/stats?${new URLSearchParams(range)}`).then((r) => r.ok ? r.json() : Promise.reject()).then(setStats).catch(() => setStats({})); }, [range, data]);
  const reject = async (id) => { const reason = await confirmAction({ title: 'Reject this submission?', confirmLabel: 'Reject', danger: true, input: { label: 'Reason for rejection', minLength: 3, maxLength: 500 } }); if (reason) act(`/submissions/${id}/reject`, { reason }); };
  const can = (c) => data.can.includes(c);
  const count = (list) => list.length === 50 ? '50+' : list.length;
  const tools = [
    ['/admin/alumni', 'Alumni records', 'Search and edit profiles', can('alumni.read')],
    ['/admin/content', 'Stories and events', 'Publish news and reunions', can('stories.manage') || can('events.manage')],
    ['/admin/import', 'Import / Export', can('alumni.import') ? 'Upload your Excel sheet' : 'Download the records', can('alumni.import') || can('alumni.export')],
    ['/admin/analytics', 'Analytics', 'Batches and departments', can('alumni.read')],
    ['/admin/team', 'Team and activity', 'Administrators and roles', data.isSuper],
    ['/admin/password', 'Password', 'Change your password', true],
  ];
  return <main className="dash">
    <header><div><h1>Admin Dashboard</h1><p>Review registrations and manage the alumni archive.</p></div>
      <div>{can('alumni.export') && <a className="button" href="/api/v1/admin/transfer/export" download>Export CSV</a>}<button className="button primary" onClick={() => act('/logout')}>Sign out</button></div></header>
    <p role="status">{message}</p>
    <nav className="tools" aria-label="Admin tools">{tools.filter((t) => t[3]).map(([to, title, text]) => <Link key={to} to={to}><strong>{title}</strong><span>{text}</span></Link>)}</nav>
    <section className="panel"><h2>Statistics</h2>{['from', 'to'].map((k) => <label key={k}>{k} <input type="date" value={range[k]} onChange={(e) => setRange({ ...range, [k]: e.target.value })} /> </label>)}{Object.entries(stats).map(([k, v]) => <p key={k}>{k}: <b>{v}</b></p>)}</section>
    <section className="panel"><h2>Registrations <b>{count(data.submissions)}</b></h2>
      {!data.submissions.length && <p>Nothing to review.</p>}
      {data.submissions.map((s) => <div className="row" key={s.id}><div><strong>{s.full_name}</strong><span>{[s.submission_type === 'profile_update' ? 'Profile update' : 'New', s.graduation_year, s.department, s.designation, s.company, s.city, s.country].filter(Boolean).join(' · ')}</span><StatusBadge status={s.email_verified_at ? 'verified' : 'unverified'} /></div>
        {s.current && <ul>{['full_name', 'graduation_year', 'department', 'designation', 'company', 'city', 'country', 'higher_education', 'linkedin_url', 'biography'].filter((k) => s[k] && String(s[k]) !== String(s.current[k] ?? '')).map((k) => <li key={k}>{k.replaceAll('_', ' ')}: {s.current[k] || 'empty'} → <b>{s[k]}</b></li>)}</ul>}{s.extras?.timeline?.map((t, i) => <p key={i}>Add {t.kind}: {t.title}, {t.organisation} {t.start_year}–{t.end_year || 'present'}</p>)}{s.extras?.privacy && <p>Hide: {Object.keys(s.extras.privacy).filter((k) => s.extras.privacy[k]).join(', ') || 'nothing'}</p>}{can('submissions.review') && <div>{(data.isSuper || s.submission_type === 'profile_update') && <button className="button primary" onClick={() => act(`/submissions/${s.id}/approve`)}>{s.submission_type === 'profile_update' ? 'Approve' : 'Publish'}</button>}<button className="button danger" onClick={() => reject(s.id)}>Reject</button></div>}</div>)}<Pager page={pg.sp} setPage={(v) => setPg((p) => ({ ...p, sp: typeof v === 'function' ? v(p.sp) : v }))} full={data.submissions.length === 50} /></section>
    <section className="panel drafts"><h2>Imported drafts <b>{count(data.drafts)}</b></h2>
      {data.isSuper && data.waiting > 0 && <div className="bulk"><div><strong>{data.waiting} {data.waiting === 1 ? 'record is' : 'records are'} waiting to be published</strong><span>Imported or unpublished records. Check them below, then approve.</span></div><button className="button primary" onClick={async () => await confirmAction({ title: `Publish all ${data.waiting} records?`, text: 'They will be visible to everyone.', confirmLabel: 'Publish all' }) && act('/alumni/publish-all')}>Approve and publish all {data.waiting}</button></div>}
      {!data.drafts.length && <p>No drafts.</p>}
      <ul>{data.drafts.map((a) => <li className="row draft" key={a.id}><div><strong>{a.full_name}</strong><span>Batch {a.graduation_year}</span></div>
        {['email', 'phone'].map((k) => <div className="contact" key={k}>{can(`contacts.${k}.read`) && <><small>{k === 'email' ? 'Email' : 'Phone'}</small><ContactReveal id={a.id} name={a.full_name} kind={k} /></>}</div>)}
        <div className="publish"><span className="chip">Not published</span>{data.isSuper && <button className="button primary" aria-label={`Publish ${a.full_name}`} onClick={() => act(`/alumni/${a.id}/publish`)}>Publish</button>}</div></li>)}</ul><Pager page={pg.dp} setPage={(v) => setPg((p) => ({ ...p, dp: typeof v === 'function' ? v(p.dp) : v }))} full={data.drafts.length === 50} /></section>
  </main>;
}
