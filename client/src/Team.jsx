import { RoleEditor } from './RoleEditor.jsx';
import { Pager } from './More.jsx';
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Skeleton, confirmAction } from './ui.jsx';
export default function Team() {
  const [data, setData] = useState(), [message, setMessage] = useState(''), [page, setPage] = useState(1), [userPage, setUserPage] = useState(1);
  async function call(path, body) {
    const res = await fetch('/api/v1/admin/super' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || 'Could not reach the server.');
    return json;
  }
  const [system, setSystem] = useState(null);
  const load = () => Promise.all([call(`/team?page=${userPage}&logs=${page}`).then(setData), call('/system').then(setSystem)]);
  useEffect(() => { load().catch((e) => setMessage(e.message)); }, [page, userPage]);
  const save = async (path, body, form) => { try { await call(path, body); form?.reset(); setMessage('Saved.'); } catch (e) { setMessage(e.message); } await load().catch(() => {}); };
  const submit = (path) => (e) => { e.preventDefault(); save(path, Object.fromEntries(new FormData(e.currentTarget)), e.currentTarget); };
  const { hash } = useLocation(), ready = Boolean(system);
  // "Site Settings" in the sidebar lands here once the settings have arrived.
  useEffect(() => { if (hash === '#settings' && ready) document.getElementById('settings')?.scrollIntoView(); }, [hash, ready]);
  const [filter, setFilter] = useState({ q: '', actor: '', from: '', to: '', page: 1 }), [logs, setLogs] = useState([]);
  useEffect(() => { let live = true; call(`/audit?${new URLSearchParams(filter)}`).then((r) => live && setLogs(r.data)).catch((e) => live && setMessage(e.message)); return () => { live = false; }; }, [filter, data]);
  if (!data) return message ? <p role="alert">{message}</p> : <Skeleton rows={6} label="Loading team" />;
  const options = data.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>);
  return <><p role="status">{message}</p>
    <header className="pagehead"><div><h2>Administrators</h2><p>Control who can sign in and what each person can do.</p></div><a className="button primary" href="#add-admin">Add administrator</a></header>
    <ul className="rows">{data.users.map((u) => <li key={u.id}>
      <div><strong>{u.email}</strong><span className={u.is_active ? 'tag on' : 'tag'}>{u.is_active ? 'Active' : 'Deactivated'}</span></div>
      <select aria-label={`Role for ${u.email}`} value={u.role_id || ''} onChange={async (e) => { const roleId = e.target.value, role = data.roles.find((r) => String(r.id) === roleId); if (await confirmAction({ title: 'Change role?', text: `${u.email} will become ${role?.name}.`, confirmLabel: 'Change role' })) save(`/users/${u.id}`, { roleId }); }}><option value="" disabled>No role</option>{options}</select>
      <div className="actions"><button type="button" onClick={() => { setFilter({ q: '', actor: u.email, from: '', to: '', page: 1 }); document.getElementById('history')?.scrollIntoView(); }}>History</button><button type="button" className={u.is_active ? 'danger' : ''} onClick={async () => await confirmAction({ title: `${u.is_active ? 'Deactivate' : 'Reactivate'} ${u.email}?`, confirmLabel: u.is_active ? 'Deactivate' : 'Reactivate', danger: u.is_active }) && save(`/users/${u.id}`, { active: !u.is_active })}>{u.is_active ? 'Deactivate' : 'Reactivate'}</button></div>
      <details><summary>Reset password</summary><form className="formgrid" onSubmit={submit(`/users/${u.id}/password`)}><label>New password (12+ characters)<input name="password" type="password" aria-label={`New password for ${u.email}`} minLength={12} autoComplete="new-password" required /></label><button className="button">Reset</button></form></details></li>)}</ul>
    <Pager page={userPage} setPage={setUserPage} full={data.users.length === 50} />
    <section className="panel" id="add-admin"><h3>Add administrator</h3><form className="formgrid" onSubmit={submit('/users')}><label>Email<input name="email" type="email" aria-label="New admin email" required /></label><label>Temporary password (12+ characters)<input name="password" type="password" aria-label="Temporary password" minLength={12} autoComplete="new-password" required /></label><label>Role<select name="roleId" aria-label="Role">{options}</select></label><button className="button primary">Add administrator</button></form></section>
    <h2>Roles</h2><div className="roles">{data.roles.filter((r) => r.name !== 'super_admin').map((r) => <RoleEditor key={r.id} role={r} permissions={data.permissions} onSave={(codes) => save(`/roles/${r.id}`, { codes })} onRename={async () => { const name = await confirmAction({ title: 'Rename role', confirmLabel: 'Rename', input: { label: 'New role name', value: r.name, minLength: 2, maxLength: 40 } }); if (name) save(`/roles/${r.id}/rename`, { name }); }} />)}</div><form className="formgrid" onSubmit={submit('/roles')}><input name="name" aria-label="New role name" placeholder="New role name" minLength={2} maxLength={40} required /><button className="button">Add role</button></form>
    {system && <><h2 id="settings">System settings</h2><form className="panel formgrid" key={JSON.stringify([system.registration_open, system.profile_updates_open, system.notify_rejections, system.session_hours, system.support_email, system.announcement])} onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget.elements; save('/settings', { registration_open: f.registration_open.checked, profile_updates_open: f.profile_updates_open.checked, notify_rejections: f.notify_rejections.checked, session_hours: Number(f.session_hours.value), support_email: f.support_email.value.trim(), announcement: f.announcement.value }); }}>
      <div className="wide toggles">{[['registration_open', 'Registration is open', 'People can send new registrations.'], ['profile_updates_open', 'Profile updates are open', 'Alumni can request changes to their profile.'], ['notify_rejections', 'Email rejection reasons to applicants', 'Sent only to verified addresses.']].map(([k, label, help]) => <label className="toggle" key={k}><input type="checkbox" name={k} defaultChecked={system[k]} /><span><strong>{label}</strong><small>{help}</small></span></label>)}</div>
      <label>Admin session length (hours) <input name="session_hours" type="number" min={1} max={24} defaultValue={system.session_hours} required /></label>
      <label>Support email <input name="support_email" type="email" defaultValue={system.support_email} /></label>
      <label className="wide">Site announcement <input name="announcement" maxLength={200} defaultValue={system.announcement} /></label>
      <div className="wide formactions"><button className="button primary">Save settings</button></div></form><p>Database {system.database_size}, {system.migrations} migrations, email {system.email_configured ? 'configured' : 'not configured'}, running {system.uptime_minutes} minutes.</p></>}
    <h2 id="history">Activity history</h2><div className="formgrid">{[['q', 'search', 'Search action or record'], ['actor', 'email', 'Admin email'], ['from', 'date', 'From'], ['to', 'date', 'To']].map(([k, type, label]) => <label key={k}>{label}<input type={type} aria-label={label} value={filter[k]} onChange={(e) => setFilter({ ...filter, [k]: e.target.value, page: 1 })} /></label>)}</div><ul className="rows">{logs.map((l) => <li key={l.id}><div><strong>{l.action}</strong><span className="tag">{l.entity_type}</span><small>{l.email || 'system'} · {new Date(l.created_at).toLocaleString()}</small></div>{Object.keys(l.metadata).length > 0 && <details><summary>Details</summary><code>{JSON.stringify(l.metadata)}</code></details>}</li>)}</ul>{!logs.length && <p>No matching activity.</p>}<Pager page={filter.page} setPage={(v) => setFilter((f) => ({ ...f, page: typeof v === 'function' ? v(f.page) : v }))} full={logs.length === 50} /></>;
}
