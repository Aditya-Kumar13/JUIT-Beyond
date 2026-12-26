import React, { useEffect, useState } from 'react';
import { checkImage } from './lib/images.js';
async function call(path, body, raw) {
  const res = await fetch('/api/v1' + path, body && { method: 'POST', headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? body : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'That did not work. Please try again.');
  return json;
}
export function PhotoUpload({ path, onSaved }) {
  const [message, setMessage] = useState('');
  const upload = async (e) => {
    const input = e.target, file = input.files[0]; if (!file) return;
    const bad = checkImage(file);
    if (bad) { input.value = ''; return setMessage(bad); }
    setMessage('Uploading…');
    try { await call(`/admin/photo/${path}`, file, true); setMessage('Photo saved.'); await onSaved?.(); } catch (err) { setMessage(err.message); }
    input.value = ''; // so the same file can be chosen again
  };
  return <label>Photo (JPG, PNG or WebP, up to 4 MB) <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} /> <span role="status">{message}</span></label>;
}
function SimpleForm({ path, extra, done, button, children }) {
  const [message, setMessage] = useState('');
  const submit = async (e) => { e.preventDefault(); const form = e.currentTarget; try { await call(path, { ...Object.fromEntries(new FormData(form)), ...extra }); form.reset(); setMessage(done); } catch (err) { setMessage(err.message); } };
  return <form className="fields" onSubmit={submit}>{children}<button className="button primary">{button}</button><p role="status">{message}</p></form>;
}
export function Signups({ id }) {
  const [list, setList] = useState(), [error, setError] = useState('');
  if (!list) return <><button type="button" className="small" onClick={() => call(`/admin/signups/${id}`).then((r) => setList(r.data)).catch((e) => setError(e.message))}>Earlier sign-ups</button> {error}</>;
  return <ul>{!list.length && <li>No sign-ups yet.</li>}{list.map((s) => <li key={s.email}>{s.name}, {s.email}</li>)}</ul>;
}
export function Forgot() {
  return <SimpleForm path="/public/forgot" done="If that account exists, a reset link has been sent." button="Send reset link"><input name="email" type="email" aria-label="Email" placeholder="Admin email" required /></SimpleForm>;
}
export function Reset() {
  return <SimpleForm path="/public/reset" extra={{ token: window.location.hash.slice(1) }} done="Password changed. You can sign in now." button="Set new password"><input name="password" type="password" aria-label="New password" placeholder="New password (12+ characters)" minLength={12} autoComplete="new-password" required /></SimpleForm>;
}
export function Verify() {
  // A button, so that mail scanners opening the link do not verify it by themselves.
  return <SimpleForm path="/public/verify" extra={{ token: window.location.hash.slice(1) }} done="Email verified. Thank you." button="Verify my email" />;
}
export function Pager({ page, setPage, full }) {
  return <div className="actions pager"><button className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button className="button" disabled={!full} onClick={() => setPage(page + 1)}>Next</button></div>;
}
