import { Button, Field } from './ui.jsx';
import { Charts } from './Charts.jsx';
import { useAdmin } from './admin/AdminLayout.jsx';
import React, { useEffect, useState } from 'react';
async function call(path, body) {
  const res = await fetch('/api/v1' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'Could not reach the server.');
  return json;
}
function useData(path, version) {
  const [data, setData] = useState();
  useEffect(() => { call(path).then(setData).catch((e) => setData({ error: e.message })); }, [path, version]);
  return data;
}
export function DeptSelect({ version, any = 'Any or not set', ...rest }) {
  const data = useData('/public/departments', version);
  if (!data?.data) return null;
  return <label>Department<select {...rest}><option value="">{any}</option>{data.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>;
}
export function Stats() {
  const s = useData('/public/stats');
  return s?.alumni > 0 ? <p>{s.alumni} alumni, {s.batches} batches, {s.countries} countries</p> : null;
}
export function Analytics() {
  const canEdit = useAdmin()?.can.includes('alumni.update');
  const data = useData('/admin/analytics'), [message, setMessage] = useState(''), [version, setVersion] = useState(0);
  async function add(e) {
    e.preventDefault(); const form = e.currentTarget;
    try { await call('/admin/departments', { name: form.name.value }); form.reset(); setVersion(version + 1); setMessage('Department added.'); } catch (err) { setMessage(err.message); }
  }
  return <>{canEdit && <form className="filterbar" onSubmit={add}><Field label="New department" name="name" required minLength={2} maxLength={100} /><Button>Add department</Button></form>}<p role="status">{message || data?.error}</p>
    <Charts version={version} /></>;
}
export function Contact({ id }) {
  const [c, setC] = useState(), [message, setMessage] = useState('');
  const show = () => call(`/admin/contact/${id}`).then(setC).catch((e) => setMessage(e.message));
  useEffect(() => { show(); }, [id]);
  async function save(e) {
    e.preventDefault();
    try { await call(`/admin/contact/${id}`, Object.fromEntries(new FormData(e.currentTarget))); setMessage('Contact saved.'); } catch (err) { setMessage(err.message); }
  }
  return <><p role="status">{message}</p>{!c ? <button type="button" onClick={show}>Show private contact</button> : <form className="fields" onSubmit={save}><label>Email<input name="email" type="email" defaultValue={c.email} readOnly={!c.canEdit} /></label><label>Phone<input name="phone" type="tel" defaultValue={c.phone} readOnly={!c.canEdit} /></label>{c.canEdit && <button className="button">Save contact</button>}{(Array.isArray(c.record) ? c.record : Object.entries(c.record || {})).map(([k, v]) => <p key={k}>{k}: {v}</p>)}</form>}</>;
}
