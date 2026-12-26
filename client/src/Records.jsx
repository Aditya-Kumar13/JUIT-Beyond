import { DegreeBadge, DegreeSelect } from './ui.jsx';
import { Link } from 'react-router-dom';
import { Pager } from './More.jsx';
import React, { useEffect, useState } from 'react';
import { Contact, DeptSelect } from './Extras.jsx';
import { ContactValue } from './ContactField.jsx';
import { useAdmin } from './admin/AdminLayout.jsx';
import { Empty, Skeleton, StatusBadge, confirmAction } from './ui.jsx';
async function call(path, body) {
  const res = await fetch('/api/v1/admin' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'Could not reach the server.');
  return json;
}
const fields = { full_name: 'Full name', graduation_year: 'Graduation year', city: 'City', country: 'Country', designation: 'Role', company: 'Company', industry: 'Industry', higher_education: 'Higher education', linkedin_url: 'LinkedIn link', biography: 'Biography' };
const groups = [['education', 'Education', 'Degree or course', 'Institution', true], ['experience', 'Professional experience', 'Role', 'Company', true], ['skill', 'Skills', 'Skill', null, false], ['certification', 'Certifications', 'Certificate', 'Issuer', true], ['link', 'Social and web links', 'https://…', 'Label, for example LinkedIn', false], ['achievement', 'Achievements', 'Achievement', 'Context', true]];
function Details({ id }) {
  const [items, setItems] = useState(null), [message, setMessage] = useState('');
  useEffect(() => { call(`/records/${id}/details`).then((r) => setItems(r.data)).catch((e) => setMessage(e.message)); }, [id]);
  if (!items) return message ? <p role="alert">{message}</p> : <Skeleton label="Loading details" />;
  const set = (i, k, v) => setItems(items.map((x, n) => n === i ? { ...x, [k]: v } : x));
  return <section><h3>Career, skills and links</h3>{groups.map(([kind, heading, main, second, years]) => <fieldset className="group" key={kind}><legend>{heading}</legend>
    {items.map((x, i) => x.kind === kind && <div className="fields" key={i}>
      <input aria-label={main} placeholder={main} value={x.title} onChange={(e) => set(i, 'title', e.target.value)} />
      {second && <input aria-label={second} placeholder={second} value={x.organisation ?? ''} onChange={(e) => set(i, 'organisation', e.target.value)} />}
      {years && ['start_year', 'end_year'].map((k) => <input key={k} type="number" aria-label={k === 'start_year' ? 'From year' : 'To year'} placeholder={k === 'start_year' ? 'From year' : 'To year'} value={x[k] ?? ''} onChange={(e) => set(i, k, e.target.value)} />)}
      <button type="button" className="danger" onClick={() => setItems(items.filter((_, n) => n !== i))}>Remove</button></div>)}
    <button type="button" className="button" onClick={() => setItems([...items, { kind, title: '', organisation: '', start_year: '', end_year: '' }])}>Add {heading.toLowerCase()}</button></fieldset>)}
    <button type="button" className="button primary" onClick={() => call(`/records/${id}/details`, { items: items.filter((x) => x.title.trim()) }).then(() => setMessage('Saved.')).catch((e) => setMessage(e.message))}>Save career, skills and links</button><p role="status">{message}</p></section>;
}
function Completeness({ a }) {
  const missing = Object.entries({ city: 'city', country: 'country', designation: 'role', company: 'company', higher_education: 'higher education', linkedin_url: 'LinkedIn', biography: 'biography', department_id: 'department' }).filter(([k]) => !a[k]).map(([, l]) => l);
  return <p><meter min="0" max="100" value={a.complete} aria-label="Profile completeness" /> {a.complete}% complete{missing.length > 0 && <> · Missing: {missing.join(', ')}</>}</p>;
}
function Danger({ a, data, back }) {
  const [typed, setTyped] = useState(''), [message, setMessage] = useState('');
  const run = (path, body) => call(`/records/${a.id}/${path}`, body).then(back).catch((e) => setMessage(e.message));
  return <section><h3>Archive and deletion</h3>
    {a.status !== 'archived' && data.canArchive && <button type="button" className="button" onClick={async () => await confirmAction({ title: 'Archive this record?', text: 'It leaves the public site and the default list. You can restore it later.', confirmLabel: 'Archive', danger: true }) && run('archive', {})}>Archive record</button>}
    {a.status === 'archived' && data.canArchive && <button type="button" className="button" onClick={() => run('restore', {})}>Restore as draft</button>}
    {a.status === 'archived' && data.canDelete && <div className="fields"><p>Permanent deletion cannot be undone. The deletion is recorded in the audit log without private details.</p>
      <input aria-label="Type the full name to confirm" placeholder={`Type “${a.full_name}” to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} />
      <button type="button" className="button danger" disabled={typed !== a.full_name} onClick={() => run('delete', { confirm: typed })}>Delete permanently</button></div>}
    <p role="status">{message}</p></section>;
}
function Duplicates({ done }) {
  const [rows, setRows] = useState(null), [open, setOpen] = useState(null), [keep, setKeep] = useState(''), [message, setMessage] = useState('');
  useEffect(() => { call('/records/duplicates').then(setRows).catch((e) => setMessage(e.message)); }, []);
  if (!rows) return <p role="status">{message || 'Looking for duplicates…'}</p>;
  const show = ['full_name', 'graduation_year', 'designation', 'company', 'city', 'country', 'status', 'complete'];
  async function merge(a, b) { const other = keep === a.id ? b : a; try { await call('/records/merge', { keepId: keep, mergeId: other.id }); setMessage('Merged. The other record is archived and its old address now redirects.'); setOpen(null); setRows(null); call('/records/duplicates').then(setRows); done(); } catch (e) { setMessage(e.message); } }
  return <section><h3>Possible duplicates</h3><p role="status">{message}</p>{!rows.data.length && <p>No likely duplicates.</p>}
    {rows.data.map((r, i) => <div key={i}><p>{r.a.full_name} and {r.b.full_name}: {r.reasons.join(', ')} <button type="button" onClick={() => { setOpen(open === i ? null : i); setKeep(r.a.id); }}>{open === i ? 'Close' : 'Compare'}</button></p>
      {open === i && <div style={{ overflowX: 'auto' }}><table><thead><tr><th></th><th>Keep this one <input type="radio" name="keep" checked={keep === r.a.id} onChange={() => setKeep(r.a.id)} aria-label="Keep first record" /></th><th>Keep this one <input type="radio" name="keep" checked={keep === r.b.id} onChange={() => setKeep(r.b.id)} aria-label="Keep second record" /></th></tr></thead>
        <tbody>{show.map((k) => <tr key={k}><th scope="row">{k.replaceAll('_', ' ')}</th><td>{r.a[k] ?? ''}</td><td>{r.b[k] ?? ''}</td></tr>)}</tbody></table>
        <p>The kept record fills its gaps from the other one. Entries, history and private details from both are kept. The other record is archived and cannot be published.</p>
        {rows.canMerge ? <button type="button" className="button primary" onClick={async () => await confirmAction({ title: 'Merge these records?', text: 'The other record will be archived.', confirmLabel: 'Merge', danger: true }) && merge(r.a, r.b)}>Merge into the selected record</button> : <p>You do not have permission to merge.</p>}</div>}</div>)}</section>;
}
function Tools({ done, canCreate }) {
  const [message, setMessage] = useState('');
  return canCreate ? <><form className="fields" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; call('/records', Object.fromEntries(new FormData(form))).then(() => { form.reset(); setMessage('Draft created. Search for it below to complete it.'); done(); }).catch((x) => setMessage(x.message)); }}>
    <input name="full_name" aria-label="New person's name" placeholder="New person's name" required /><input name="graduation_year" type="number" aria-label="Graduation year" placeholder="Graduation year" required /><DegreeSelect /><button className="button">Add record</button></form><p role="status">{message}</p></> : null;
}
// Everything an admin needs about one person, before the edit form. Contact fields appear only if the server sent them.
function Summary({ a }) {
  return <dl className="summary">{[['Full name', a.full_name], ['Graduation year', a.graduation_year], ['JUIT Degree Level', a.juit_degree_level], ['Department', a.department], ['Location', [a.city, a.country].filter(Boolean).join(', ')]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">Not set</span>}</dd></div>)}
    {[['email', 'Email address'], ['phone', 'Phone number']].map(([k, label]) => a[k] !== undefined && <div key={k}><dt>{label}</dt><dd><ContactValue kind={k} value={a[k]} name={a.full_name} /></dd></div>)}</dl>;
}
export function Records() {
  const empty = { q: '', batch: '', place: '', designation: '', company: '', department: '', status: 'active' };
  const me = useAdmin();
  const canContact = ['contacts.email.read', 'contacts.phone.read', 'alumni.contact.read', 'alumni.contact.update'].some((c) => me?.can.includes(c));
  const [data, setData] = useState(), [editing, setEditing] = useState(null), [message, setMessage] = useState(''), [version, setVersion] = useState(0), [page, setPage] = useState(1), [filter, setFilter] = useState(empty), [dups, setDups] = useState(false);
  useEffect(() => { let live = true; call(`/records?page=${page}&${new URLSearchParams(filter)}`).then((r) => { if (!live) return; if (!r.data.length && page > 1) setPage(Math.min(page - 1, r.pages)); else setData(r); }).catch((e) => live && setMessage(e.message)); return () => { live = false; }; }, [version, page, filter]);
  const change = (k, v) => { setFilter({ ...filter, [k]: v }); setPage(1); };
  async function submit(e) {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget));
    try { await call(`/records/${editing.id}`, { ...d, consent: d.consent === 'on' }); setEditing(null); setMessage('Saved.'); setVersion((v) => v + 1); } catch (err) { setMessage(err.message); }
  }
  useEffect(() => { const id = new URLSearchParams(window.location.search).get('edit'); if (id) call(`/records/${id}/profile`).then((r) => (r.canEdit ? setEditing(r.data) : setMessage('You do not have permission to edit this record.'))).catch((e) => setMessage(e.message)); }, []);
  if (!data) return message ? <p role="alert">{message}</p> : <Skeleton rows={6} label="Loading records" />;
  const back = () => { setEditing(null); setVersion((v) => v + 1); };
  return <><p role="status">{message}</p>{editing ? <><h2>{editing.full_name} <StatusBadge status={editing.status} /></h2><Completeness a={editing} /><Summary a={editing} /><form className="fields" key={editing.id} onSubmit={submit}>
    {Object.entries(fields).map(([n, label]) => <label key={n}>{label}{n === 'biography' ? <textarea name={n} rows={4} maxLength={3000} defaultValue={editing[n] ?? ''} /> : <input name={n} defaultValue={editing[n] ?? ''} maxLength={200} required={n === 'full_name' || n === 'graduation_year'} />}</label>)}
    <DeptSelect name="department_id" defaultValue={editing.department_id || ''} />
    <DegreeSelect value={editing.juit_degree_level} /><label>Status<select name="status" defaultValue={editing.status === 'archived' ? 'draft' : editing.status} disabled={editing.status === 'archived'}><option>draft</option><option>published</option></select></label>
    <label><span><input type="checkbox" name="consent" defaultChecked={editing.consent} /> This person consented to a public profile</span></label>
    <button className="button primary" disabled={editing.status === 'archived'}>Save changes</button><button type="button" className="ghost" onClick={back}>Back to list</button></form>
    {editing.status === 'archived' && <p>This record is archived. Restore it to edit.</p>}
    {data.canEdit && editing.status !== 'archived' && <><Details key={`d${editing.id}`} id={editing.id} /></>}
    {canContact && <Contact key={editing.id} id={editing.id} />}<Danger a={editing} data={data} back={back} /></>
    : <><Tools canCreate={data.canCreate} done={() => setVersion((v) => v + 1)} />
      <div className="panel formgrid filters"><label className="wide">Search<input type="search" aria-label="Search" placeholder="Name, email, phone, company, role or place" value={filter.q} onChange={(e) => change('q', e.target.value)} /></label>{[['batch', 'Batch year'], ['place', 'City or country'], ['designation', 'Designation'], ['company', 'Company']].map(([k, label]) => <label key={k}>{label}<input aria-label={label} value={filter[k]} onChange={(e) => change(k, e.target.value)} /></label>)}
        <DeptSelect value={filter.department} onChange={(e) => change('department', e.target.value)} /><label>Show<select value={filter.status} onChange={(e) => change('status', e.target.value)}><option value="active">All except archived</option><option value="draft">Drafts</option><option value="published">Published</option><option value="archived">Archived</option><option value="all">Everything</option></select></label>
        <div className="wide formactions"><button type="button" className="button" onClick={() => { setFilter(empty); setPage(1); }}>Clear filters</button><button type="button" className="button" onClick={() => setDups(!dups)}>{dups ? 'Hide duplicates' : 'Find duplicates'}</button></div></div>
      {dups && <Duplicates done={() => setVersion((v) => v + 1)} />}
      <p role="status">{data.total} {data.total === 1 ? 'record' : 'records'}{data.total > 0 && ` · page ${data.page} of ${data.pages}`}</p>{!data.data.length && <Empty title="No records found." text="Try different search words or filters."><button type="button" className="button" onClick={() => { setFilter(empty); setPage(1); }}>Clear filters</button></Empty>}
      <ul className="records">{data.data.map((a) => <li className="record" key={a.id}>
        <div><strong><Link to={`/admin/alumni/${a.id}`}>{a.full_name}</Link></strong> <DegreeBadge value={a.juit_degree_level} /><br /><small>{[`Batch ${a.graduation_year}`, a.department, [a.city, a.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</small><br /><small><StatusBadge status={a.status} /> {a.complete}% complete</small></div>
        <div className="contacts">{a.email !== undefined && <ContactValue kind="email" value={a.email} name={a.full_name} />}{a.phone !== undefined && <ContactValue kind="phone" value={a.phone} name={a.full_name} />}</div>
        <div className="actions"><Link className="button" to={`/admin/alumni/${a.id}`}>View profile</Link>{data.canEdit && <button type="button" className="small" aria-label={`${a.status === 'archived' ? 'Open' : 'Edit'} ${a.full_name}`} onClick={() => { setMessage(''); setEditing(a); }}>{a.status === 'archived' ? 'Open' : 'Edit'}</button>}</div></li>)}</ul>
      <Pager page={page} setPage={setPage} full={page < data.pages} /></>}</>;
}
export function Password() {
  const [message, setMessage] = useState('');
  async function submit(e) {
    e.preventDefault(); const form = e.currentTarget;
    try { await call('/password', Object.fromEntries(new FormData(form))); form.reset(); setMessage('Password changed.'); } catch (err) { setMessage(err.message); }
  }
  return <form className="fields" onSubmit={submit}><p role="status">{message}</p>
    <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
    <label>New password (12+ characters)<input name="next" type="password" autoComplete="new-password" minLength={12} maxLength={200} required /></label>
    <button className="button primary">Change password</button></form>;
}
