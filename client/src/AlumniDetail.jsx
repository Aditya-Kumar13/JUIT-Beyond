import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ContactValue } from './ContactField.jsx';
import { linkParts } from './lib/links.js';
import { Skeleton, StatusBadge } from './ui.jsx';
const groups = { Overview: ['graduation_year', 'department', 'status', 'complete', 'consent', 'id'], Education: ['juit_degree_level', 'higher_education'], Professional: ['company', 'designation', 'industry', 'linkedin_url'], Location: ['city', 'country'] };
const hidden = ['full_name', 'details', 'record', 'email', 'phone', 'department_id', 'public_profile_consent', 'privacy', 'profile_image_url'];
const name = (k) => ({ id: 'Record ID', complete: 'Completeness (%)', linkedin_url: 'LinkedIn', higher_education: 'Higher studies', juit_degree_level: 'JUIT Degree Level', graduation_year: 'Passing-out year' }[k] || k[0].toUpperCase() + k.slice(1).replaceAll('_', ' '));
const show = (v) => v === null || v === undefined || v === '' ? <span className="muted">Not provided</span> : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).startsWith('https://') ? <a href={v} target="_blank" rel="noreferrer">{v}</a> : String(v);
const Fields = ({ title, items }) => <section className="panel"><h3>{title}</h3><dl className="fieldlist">{items.map(([k, v]) => <div key={k}><dt>{name(k)}</dt><dd>{show(v)}</dd></div>)}</dl></section>;
export function AlumniDetail() {
  const { id } = useParams(), [res, setRes] = useState(), [error, setError] = useState('');
  useEffect(() => { setRes(); setError(''); fetch(`/api/v1/admin/records/${id}/profile`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message); setRes(j); }).catch((e) => setError(e.message)); }, [id]);
  if (!res) return error ? <p role="alert">{error}</p> : <Skeleton rows={6} label="Loading record" />;
  const a = res.data, used = Object.values(groups).flat();
  const rest = Object.keys(a).filter((k) => !used.includes(k) && !hidden.includes(k));
  return <><p><Link to="/admin/alumni">← All alumni</Link></p><header className="pagehead"><div><h2>{a.full_name}</h2><p>Batch {a.graduation_year} <StatusBadge status={a.status} /></p></div><div className="actions">{res.canEdit && <Link className="button primary" to={`/admin/alumni?edit=${a.id}`}>Edit</Link>}{a.status === 'published' && a.consent && <Link className="button" to={`/alumni/${a.slug}`}>Public profile</Link>}</div></header>
    {(a.email !== undefined || a.phone !== undefined) && <section className="panel"><h3>Contact</h3>{['email', 'phone'].map((k) => a[k] !== undefined && <p key={k}>{a[k] ? <ContactValue kind={k} value={a[k]} name={a.full_name} /> : <span className="muted">No {k} provided</span>}</p>)}</section>}
    {Object.entries(groups).map(([t, keys]) => <Fields key={t} title={t} items={keys.map((k) => [k, a[k]])} />)}
    {a.details.length > 0 && <section className="panel"><h3>Career, education and more</h3>{a.details.map((d, i) => { const link = d.kind === 'link' && linkParts(d); return <p key={i}>{link ? <a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a> : <><b>{d.title}</b> {d.organisation}</>} <small>{[d.start_year, d.end_year].filter(Boolean).join(' to ')} ({d.kind})</small></p>; })}</section>}
    {a.record && Object.keys(a.record).length > 0 && <Fields title="Imported student record" items={Object.entries(a.record)} />}
    <Fields title="Other information" items={rest.map((k) => [k, a[k]])} /></>;
}
