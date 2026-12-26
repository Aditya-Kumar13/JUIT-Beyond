import React, { useEffect, useState } from 'react';
import { Skeleton, Button, Field, degrees } from './ui.jsx';
import { DeptSelect } from './Extras.jsx';
const blank = { from: '', to: '', departmentId: '', degree: '' };
const colors = ['#192640', '#467FA6', '#A6533E', '#A3A58F', '#D9CBB3', '#6d7f99'];
function Bars({ title, list }) {
  const max = Math.max(1, ...list.map((r) => r.count));
  return <section className="panel chart"><h3>{title}</h3>{!list.length ? <p>No data for this period.</p> : <ol className="bars">{list.map((r) => <li key={r.label} title={`${r.label}: ${r.count}`}><b>{r.count}</b><i style={{ height: `${(r.count / max) * 160}px` }} /><span>{r.label}</span></li>)}</ol>}</section>;
}
function HBars({ title, list }) {
  const max = Math.max(1, ...list.map((r) => r.count));
  return <section className="panel chart"><h3>{title}</h3>{!list.length ? <p>No data for this period.</p> : <ul className="hbars">{[...list].sort((a, b) => b.count - a.count).map((r) => <li key={r.label} title={`${r.label}: ${r.count}`}><span>{r.label}</span><i aria-hidden="true"><i style={{ width: `${(r.count / max) * 100}%` }} /></i><b>{r.count}</b></li>)}</ul>}</section>;
}
function Donut({ title, list, note }) {
  const total = list.reduce((n, r) => n + r.count, 0); let at = 0;
  const stops = list.map((r, i) => `${colors[i % 6]} ${at}% ${(at += (r.count / total) * 100)}%`).join(',');
  return <section className="panel chart"><h3>{title}</h3>{note && <small>{note}</small>}{!total ? <p>No data for this period.</p> : <div className="donut"><div aria-hidden="true" style={{ background: `conic-gradient(${stops})` }}><b>{total}</b></div><ul>{list.map((r, i) => <li key={r.label}><i style={{ background: colors[i % 6] }} />{r.label}: {r.count} ({Math.round((r.count / total) * 100)}%)</li>)}</ul></div>}</section>;
}
export function Charts({ version }) {
  const [draft, setDraft] = useState(blank), [invalid, setInvalid] = useState(''), [range, setRange] = useState(draft), [data, setData] = useState(), [error, setError] = useState('');
  useEffect(() => { let live = true; setData(); setError(''); fetch(`/api/v1/admin/analytics?${new URLSearchParams(range)}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message); if (live) setData(j); }).catch((e) => live && setError(e.message)); return () => { live = false; }; }, [range, version]);
  const [subs, setSubs] = useState({});
  useEffect(() => { fetch(`/api/v1/admin/stats?${new URLSearchParams(range)}`).then((r) => r.ok ? r.json() : {}).then(setSubs).catch(() => setSubs({})); }, [range]);
  const t = data?.totals;
  const top = (list) => list.length > 6 ? [...list.slice(0, 5), { label: 'Other', count: list.slice(5).reduce((n, r) => n + r.count, 0) }] : list;
  return <><form className="filterbar" noValidate onSubmit={(e) => { e.preventDefault(); const bad = draft.from && draft.to && draft.from > draft.to; setInvalid(bad ? '“Added from” must be on or before “Added to”.' : ''); if (!bad) setRange(draft); }}><Field label="JUIT degree" as="select" value={draft.degree} onChange={(e) => setDraft({ ...draft, degree: e.target.value })}><option value="">All degrees</option>{degrees.map((d) => <option key={d}>{d}</option>)}</Field><DeptSelect version={version} any="All departments" value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })} />{['from', 'to'].map((k) => <Field key={k} label={`Added ${k}`} type="date" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />)}<Button primary>Apply</Button><Button type="button" onClick={() => { setDraft(blank); setRange(blank); setInvalid(''); }}>Reset</Button></form>
    {invalid && <p className="field-error" role="alert">{invalid}</p>}{(range.departmentId || range.degree) && <p>Submission counts are not filtered by department or degree.</p>}
    {error ? <p role="alert">{error}</p> : !data && <Skeleton rows={4} label="Loading charts" />}
    {data && <><dl className="stats">{[['Total alumni', t.total], ['Published', t.published], ['Archived', t.archived], ['Batches', t.batches], ['Departments', t.departments], ['With email', t.email], ['With phone', t.phone], ...Object.entries(subs).filter(([k]) => k.startsWith('Submissions'))].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <Bars title="Alumni by passing-out year" list={[...data.batches].sort((a, b) => a.label - b.label)} />
      <div className="chart-grid"><Donut title="Publication status" list={data['By status']} /><Donut title="Alumni by country" list={top(data['By country'])} /><Donut title="Profile completeness" note="Share of nine profile fields that are filled in." list={data.completeness} />
        {[['Email', t.email], ['Phone', t.phone]].map(([k, v]) => <Donut key={k} title={`${k} coverage`} list={t.total ? [{ label: `With ${k.toLowerCase()}`, count: v }, { label: 'Without', count: t.total - v }] : []} />)}</div>
      <div className="chart-grid"><HBars title="Alumni by Indian state" list={data.states} /><HBars title="Alumni by department" list={data['By department']} /><HBars title="Alumni by JUIT degree level" list={data['By degree'] ?? []} /></div></>}</>;
}
