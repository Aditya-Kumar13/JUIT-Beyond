import { PhotoUpload, Signups } from './More.jsx';
import { EventDetail } from './Events.jsx';
import EventFields from './EventFields.jsx';
import { savePoster } from './lib/save-poster.js';
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { postPath } from './lib/paths.js';
import { Crumbs, Empty, Forbidden, Skeleton, StatusBadge, confirmAction } from './ui.jsx';
async function call(path, body) {
  const res = await fetch('/api/v1' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'Could not reach the server.');
  return json;
}
function usePosts(query) {
  const [state, setState] = useState({});
  useEffect(() => { let live = true; call(`/public/posts?${query}`).then((r) => live && setState({ query, rows: r.data })).catch((e) => live && setState({ query, error: e.message })); return () => { live = false; }; }, [query]);
  // Never hand back the answer to an earlier query, even for one render.
  return state.query === query ? state : {};
}
const day = (v) => new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
export function PostList({ kind }) {
  const { rows, error } = usePosts(`kind=${kind}`), [q, setQ] = useState('');
  if (!rows) return error ? <p role="alert">{error}</p> : <Skeleton rows={4} />;
  if (!rows.length) { const [head, text, action] = kind === 'achievement' ? ['No achievements published yet.', 'Awards, research and career milestones appear here after review.', 'Add to your profile'] : ['Your journey is part of our story.', 'Share your experiences, milestones and memories with the JUIT community.', 'Share your journey']; return <div className="empty"><h2>{head}</h2><p>{text}</p><Link className="button" to={kind === 'achievement' ? '/profile-update' : '/profile-update#journey'}>{action}</Link></div>; }
  const shown = rows.filter((p) => `${p.title} ${p.body} ${p.person?.name || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <><div className="fields"><input type="search" aria-label="Search" placeholder="Search by title, text or name" value={q} onChange={(e) => setQ(e.target.value)} /></div>{!shown.length && <Empty title="No matches." text={`Nothing matches “${q}”.`}><button type="button" className="button" onClick={() => setQ('')}>Clear search</button></Empty>}
    <div className="gallery">{shown.map((p) => <Link className="card" key={p.id} to={postPath(p)}>{p.image_url && <img className="pic pic-card" src={p.image_url} alt="" loading="lazy" decoding="async" />}{p.featured && <small className="tag">Featured</small>}<h3>{p.title}</h3><small>{day(p.event_date || p.created_at)}{p.person && ` · ${p.person.name}`}</small><p>{p.body.slice(0, 140)}{p.body.length > 140 && '…'}</p></Link>)}</div></>;
}
export function PostPage() {
  const { slug } = useParams(); const { rows, error } = usePosts(`slug=${encodeURIComponent(slug)}`);
  const p = rows?.[0], { pathname } = useLocation();
  if (!p) return error ? <p role="alert">{error}</p> : rows ? <Empty title="Page not found."><Link className="button" to="/">Go to homepage</Link></Empty> : <Skeleton rows={5} />;
  // Old links (an achievement under /stories, for example) move to the right address.
  if (pathname !== postPath(p)) return <Navigate to={postPath(p)} replace />;
  if (p.kind === 'event') return <EventDetail event={p} />;
  const [back, label] = { story: ['/stories', 'stories'], achievement: ['/achievements', 'achievements'] }[p.kind];
  return <article className="post"><Crumbs items={[['Home', '/'], [label[0].toUpperCase() + label.slice(1), back], [p.title]]} /><Link to={back}>← All {label}</Link><h2>{p.title}</h2><p><small>{day(p.event_date || p.created_at)}</small>{p.person && <> · <Link to={`/alumni/${p.person.slug}`}>{p.person.name}</Link></>}</p>{p.image_url && <img className="pic" src={p.image_url} alt="" />}{p.body.split(/\n\s*\n/).map((t, i) => <p className="body" key={i}>{t}</p>)}</article>;
}
export function Editor({ type }) {
  const [data, setData] = useState(), [editing, setEditing] = useState(null), [message, setMessage] = useState(''), [version, setVersion] = useState(0);
  const [kind, setKind] = useState(type || ''), [poster, setPoster] = useState({ file: null, remove: false }), [busy, setBusy] = useState(false);
  const load = () => call('/admin/posts').then(setData);
  const edit = (p) => { setEditing(p); setKind(p?.kind || type || ''); setPoster({ file: null, remove: false }); setVersion((v) => v + 1); };
  useEffect(() => { load().catch((e) => setMessage(e.message)); }, []);
  const done = async (text) => { setMessage(text); edit(null); await load(); };
  async function submit(e) {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setMessage('');
    try {
      const saved = await call(`/admin/posts${editing ? `/${editing.id}` : ''}`, { eventDate: '', ...d, published: d.published === 'on', featured: d.featured === 'on' });
      try { if (d.kind === 'event') await savePoster(saved.id, poster); await done('Saved.'); }
      // The event exists now, so keep editing it rather than creating a second copy on retry.
      catch (err) { await load(); setEditing({ ...editing, ...d, id: saved.id, event_date: d.eventDate, event_time: d.eventTime, google_form_url: d.googleFormUrl }); setMessage(`Saved, but: ${err.message}`); }
    } catch (err) { setMessage(err.message); }
    setBusy(false);
  }
  const remove = async (p) => { if (!await confirmAction({ title: `Delete “${p.title}”?`, text: 'This cannot be undone.', confirmLabel: 'Delete', danger: true })) return; try { await call(`/admin/posts/${p.id}/delete`, {}); await done('Deleted.'); } catch (err) { setMessage(err.message); } };
  if (!data) return message ? <p role="alert">{message}</p> : <Skeleton rows={5} label="Loading content" />;
  if (!data.kinds.length || (type && !data.kinds.includes(type))) return <Forbidden />;
  const kinds = type ? [type] : data.kinds, items = data.data.filter((p) => !type || p.kind === type);
  return <><header className="pagehead"><div><h2>{editing ? `Edit ${editing.title}` : 'Create content'}</h2><p>Stories, achievements and events. Drafts stay private until published.</p></div></header><p role="status">{message}</p>
    <form className="panel editor" key={`${editing?.id}-${version}`} onSubmit={submit}>
    <fieldset className="formgrid"><legend>Basic information</legend>
      <label>Type<select name="kind" aria-label="Type" defaultValue={editing?.kind || kinds[0]} onChange={(e) => setKind(e.target.value)}>{(editing ? data.kinds : kinds).map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>Title<input name="title" aria-label="Title" required minLength={3} maxLength={160} defaultValue={editing?.title} /></label>
      <label className="wide">Text<textarea name="body" aria-label="Text" rows={8} required maxLength={20000} defaultValue={editing?.body} /></label></fieldset>
    {(kind || editing?.kind || kinds[0]) === 'event' && <EventFields editing={editing} poster={poster} onPoster={setPoster} />}
    <fieldset className="formgrid"><legend>Publishing</legend>
      <label>Alumni profile link (optional)<input name="alumniSlug" aria-label="Alumni profile link" defaultValue={editing?.person?.slug || ''} /></label>
      <label className="check"><input type="checkbox" name="published" defaultChecked={editing?.published} /> Published</label>
      <label className="check"><input type="checkbox" name="featured" defaultChecked={editing?.featured} /> Featured (shown first)</label></fieldset>
    <div className="actions"><button className="button primary" disabled={busy}>{editing ? 'Save changes' : 'Create'}</button>{editing && <button type="button" className="button" onClick={() => edit(null)}>Cancel</button>}</div></form>
    <h3>All content</h3>{!items.length && <Empty title="Nothing here yet." text="Use the form above to create the first one." />}
    <ul className="rows">{items.map((p) => <li key={p.id}>
      {p.image_url ? <img className="thumb" src={`/api/v1/admin/posts/${p.id}/poster?v=${encodeURIComponent(p.image_url)}`} alt={`Image for ${p.title}`} loading="lazy" /> : <span className="thumb" aria-hidden="true">{p.kind[0].toUpperCase()}</span>}
      <div><strong>{p.title}</strong><small>{[p.kind, p.event_date, p.event_time, p.kind === 'event' && (p.google_form_url ? 'registration link added' : 'no registration link')].filter(Boolean).join(' · ')}</small>
        <StatusBadge status={p.published ? 'published' : 'unpublished'} />{p.featured && <span className="tag">Featured</span>}</div>
      <div className="actions">{p.published && <Link className="button" to={postPath(p)}>View</Link>}<button type="button" aria-label={`Edit ${p.title}`} onClick={() => { edit(p); window.scrollTo({ top: 0 }); }}>Edit</button><button type="button" className="danger" aria-label={`Delete ${p.title}`} onClick={() => remove(p)}>Delete</button></div>
      <div className="extra">{p.kind !== 'event' ? <PhotoUpload path={`post/${p.id}`} onSaved={() => load().catch((e) => setMessage(e.message))} /> : <Signups id={p.id} />}</div></li>)}</ul></>;
}
