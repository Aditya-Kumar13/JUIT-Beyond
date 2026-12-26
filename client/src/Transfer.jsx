import React, { useEffect, useRef, useState } from 'react';
import { useAdmin } from './admin/AdminLayout.jsx';
const names = { name: 'Name', completed: 'Completion date', scroll: 'Scroll year', email: 'Email', phone: 'Phone', reg: 'Registration no.', roll: 'Roll no.', branch: 'Branch', city: 'City', country: 'Country', role: 'Designation', company: 'Company', industry: 'Industry', linkedin: 'LinkedIn', study: 'Higher education', father: 'Father’s name', admitted: 'Academic year', course: 'Course', source: 'Source' };
const label = { new: 'New record', update: 'Update existing', unchanged: 'Unchanged', review: 'Needs your decision', invalid: 'Invalid' };
async function api(path, options) {
  const res = await fetch('/api/v1/admin/transfer' + path, options), json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'The request failed.');
  return json;
}
export default function Transfer() {
  const can = useAdmin()?.can ?? [], canImport = can.includes('alumni.import'), canExport = can.includes('alumni.export'), canUpdate = can.includes('alumni.update');
  const [file, setFile] = useState(null), [mode, setMode] = useState(() => (canUpdate ? 'update' : 'insert')), [map, setMap] = useState({}), [preview, setPreview] = useState(null), [decisions, setDecisions] = useState({}), [onlyIssues, setOnlyIssues] = useState(false);
  const [job, setJob] = useState(null), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [history, setHistory] = useState([]), [filter, setFilter] = useState({});
  const timer = useRef();
  const load = () => api('/history').then((r) => setHistory(r.data)).catch(() => {});
  useEffect(() => { if (canImport) load(); return () => clearInterval(timer.current); }, [canImport]);
  const reset = () => { setPreview(null); setJob(null); setDecisions({}); };
  async function doPreview(nextMap = map) {
    setBusy(true); setMessage(''); reset();
    try { setPreview(await api(`/preview?${new URLSearchParams({ mode, map: JSON.stringify(nextMap), name: file.name })}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })); }
    catch (e) { setMessage(e.message); }
    setBusy(false);
  }
  async function confirm() {
    setBusy(true); setMessage('');
    try {
      await api(`/jobs/${preview.jobId}/decisions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decisions }) });
      await api(`/jobs/${preview.jobId}/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
      const id = preview.jobId; setJob({ status: 'running', progress: 0, total: preview.counts.total, id });
      timer.current = setInterval(async () => {
        const j = await api(`/jobs/${id}`).catch(() => null); if (!j) return; setJob({ ...j, id });
        if (j.status !== 'running') { clearInterval(timer.current); setBusy(false); setPreview(null); load(); }
      }, 700);
    } catch (e) { setMessage(e.message); setBusy(false); }
  }
  // What will actually be written, given the choices made below.
  const writes = preview ? preview.counts.new + preview.counts.update
    - Object.entries(decisions).filter(([n, d]) => d.action === 'skip' && ['new', 'update'].includes(preview.rows.find((r) => r.n === Number(n))?.status)).length
    + Object.entries(decisions).filter(([n, d]) => d.action !== 'skip' && preview.rows.find((r) => r.n === Number(n))?.status === 'review').length : 0;
  const rows = preview?.rows.filter((r) => !onlyIssues || r.status === 'invalid' || r.status === 'review' || r.warnings.length) ?? [];
  return <>{canImport && <><div className="fields"><label>Excel (.xlsx) or CSV file<input type="file" accept=".xlsx,.csv" disabled={busy} onChange={(e) => { setFile(e.target.files[0] || null); setMap({}); reset(); setMessage(''); }} /></label>
    <label>Mode<select value={mode} onChange={(e) => { setMode(e.target.value); reset(); }}><option value="insert">Add new records only</option>{canUpdate && <option value="update">Add new and update matches</option>}</select></label>
    <button className="button" disabled={!file || busy} onClick={() => doPreview()}>Preview</button></div>
  {mode === 'update' && <p>Update mode replaces stored values, including email and phone, with the filled cells in your file. Blank cells never erase anything. Check the old and new values below before you confirm.</p>}
  <p role="status">{busy && !job ? 'Working…' : message}</p>
  {job && <p role="status"><progress max={job.total || 1} value={job.status === 'completed' ? job.total : job.progress} /> {job.status === 'running' && `Importing… ${job.progress} of ${job.total} rows`}
    {job.status === 'completed' && <>Done: {job.added} inserted, {job.updated} updated, {job.unchanged} unchanged, {job.skipped} skipped ({job.review} of them need review), {job.failed} failed. <a href={`/api/v1/admin/transfer/jobs/${job.id}/report`}>Download report</a></>}
    {job.status === 'failed' && <>The import failed and nothing was changed. {job.error}</>}</p>}
  {preview && <><h3>Preview of {file.name}</h3>
    <p>{preview.counts.total} rows: <b>{preview.counts.new}</b> new, <b>{preview.counts.update}</b> to update, <b>{preview.counts.unchanged}</b> unchanged, <b>{preview.counts.review}</b> conflicting or unclear, <b>{preview.counts.invalid}</b> invalid (<b>{preview.counts.missing}</b> missing required fields), <b>{preview.counts.warnings}</b> with warnings. Nothing has been saved yet.</p>
    <details><summary>Check column mapping</summary><div className="fields">{Object.entries(names).map(([k, l]) => <label key={k}>{l}<select value={preview.mapping[k]} onChange={(e) => { const next = { ...preview.mapping, [k]: Number(e.target.value) }; setMap(next); doPreview(next); }}><option value={-1}>Not imported</option>{preview.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></label>)}</div></details>
    <label><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Show only rows with problems</label>
    <div style={{ overflowX: 'auto' }}><table className="stack"><thead><tr><th>Row</th><th>Name</th><th>Batch</th><th>City</th><th>Company</th><th>Email</th><th>Phone</th><th>Result and notes</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.n}><td data-label="Row">{r.n}</td><td data-label="Name">{r.name}</td><td data-label="Batch">{r.batch}</td><td data-label="City">{r.city}</td><td data-label="Company">{r.company}</td><td data-label="Email">{r.email}</td><td data-label="Phone">{r.phone}</td>
        <td>{label[r.status]}
          {r.status === 'review' && <select aria-label={`Decision for row ${r.n}`} value={decisions[r.n]?.action === 'update' ? `update:${decisions[r.n].alumniId}` : decisions[r.n]?.action || 'skip'} onChange={(e) => { const [action, alumniId] = e.target.value.split(':'); setDecisions({ ...decisions, [r.n]: { action, ...(alumniId && { alumniId }) } }); }}>
            <option value="skip">Skip this row</option>
            <option value="new">Add as a new record anyway</option>
            {can.includes('alumni.update') && r.candidates.filter((c) => c.id).map((c) => <option key={c.id} value={`update:${c.id}`}>Update {c.name} ({c.batch})</option>)}
          </select>}
          {r.status === 'update' && <label><input type="checkbox" checked={decisions[r.n]?.action !== 'skip'} onChange={(e) => setDecisions(({ [r.n]: _, ...rest }) => e.target.checked ? rest : { ...rest, [r.n]: { action: 'skip' } })} /> Apply to this record</label>}
          {r.changes?.length > 0 && <ul className="changes">{r.changes.map((c) => <li key={c.field}>{names[c.field] || c.field}: <s>{c.from || 'empty'}</s> → <b>{c.to}</b></li>)}</ul>}
          <small>{[...r.notes, ...r.warnings, ...(r.status === 'review' ? r.candidates.map((c) => `matches ${c.name}: ${c.reasons.join(', ')}`) : [])].join('; ')}</small></td></tr>)}</tbody></table></div>
    {preview.counts.total > preview.shown && <p>Showing {preview.shown} rows, those needing attention first. All rows are checked and included in the report.</p>}
    <a className="button" href={`/api/v1/admin/transfer/jobs/${preview.jobId}/report`}>Download issue report</a>
    <button className="button primary" disabled={busy || writes < 1} onClick={confirm}>Confirm import</button></>}</>}
  {canExport && <><h3>Export</h3><p>Your export includes: name, batch, location, role and company{can.includes('contacts.email.export') ? ', email' : ''}{can.includes('contacts.phone.export') ? ', phone' : ''}. {!can.includes('contacts.email.export') && !can.includes('contacts.phone.export') ? 'Email and phone are left out because you do not have permission to export them.' : ''}</p>
  <div className="fields">{['batch', 'department', 'country', 'company'].map((k) => <input key={k} aria-label={k} placeholder={`${k} (optional)`} onChange={(e) => setFilter({ ...filter, [k]: e.target.value })} />)}<a className="button" href={`/api/v1/admin/transfer/export?${new URLSearchParams(filter)}`} download>Export CSV</a></div></>}
  {canImport && <><h3>Import history</h3>{!history.length && <p>No imports yet.</p>}{history.length > 0 && <div style={{ overflowX: 'auto' }}><table className="stack"><thead><tr><th>File</th><th>By</th><th>When</th><th>Status</th><th>Rows</th><th>Added</th><th>Updated</th><th>Skipped</th><th>Failed</th><th>Report</th></tr></thead>
    <tbody>{history.map((h) => <tr key={h.id}><td data-label="File">{h.file_name}</td><td data-label="By">{h.admin}</td><td data-label="When">{new Date(h.completed_at || h.created_at).toLocaleString()}</td><td data-label="Status">{h.status === 'previewed' ? 'previewed only' : h.status}{h.error && `: ${h.error}`}</td><td data-label="Rows">{h.total_rows}</td><td data-label="Added">{h.added}</td><td data-label="Updated">{h.updated}</td><td data-label="Skipped">{h.skipped}</td><td data-label="Failed">{h.failed_rows}</td><td data-label="Report"><a href={`/api/v1/admin/transfer/jobs/${h.id}/report`}>Download</a></td></tr>)}</tbody></table></div>}</>}</>;
}
