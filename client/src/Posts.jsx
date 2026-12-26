import { PhotoUpload, Signups } from './More.jsx';
import { EventDetail } from './Events.jsx';
import EventFields from './EventFields.jsx';
import { savePoster } from './lib/save-poster.js';
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
async function call(path, body) {
  const res = await fetch('/api/v1' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'Could not reach the server.');
  return json;
}
function usePosts(query) {
  const [state, setState] = useState({});
  useEffect(() => { let live = true; setState({}); call(`/public/posts?${query}`).then((r) => live && setState({ rows: r.data })).catch((e) => live && setState({ error: e.message })); return () => { live = false; }; }, [query]);
  return state;
}
const day = (v) => new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
export function PostList({ kind }) {
  const { rows, error } = usePosts(`kind=${kind}`), [q, setQ] = useState('');
  if (!rows) return <p role="status">{error || 'Loading…'}</p>;
  if (!rows.length) { const [head, text, action] = kind === 'achievement' ? ['No achievements published yet.', 'Awards, research and career milestones appear here after review.', 'Add to your profile'] : ['Your journey is part of our story.', 'Share your experiences, milestones and memories with the JUIT community.', 'Share your journey']; return <div className="empty"><h2>{head}</h2><p>{text}</p><Link className="button" to="/profile-update">{action}</Link></div>; }
  const shown = rows.filter((p) => `${p.title} ${p.body} ${p.person?.name || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <><div className="fields"><input type="search" aria-label="Search" placeholder="Search by title, text or name" value={q} onChange={(e) => setQ(e.target.value)} /></div>{!shown.length && <p>No matches.</p>}
    <div className="gallery">{shown.map((p) => <Link className="card" key={p.id} to={`/stories/${p.slug}`}>{p.image_url && <img className="pic" src={p.image_url} alt="" />}{p.featured && <small className="tag">Featured</small>}<h3>{p.title}</h3><small>{day(p.event_date || p.created_at)}{p.person && ` · ${p.person.name}`}</small><p>{p.body.slice(0, 140)}{p.body.length > 140 && '…'}</p></Link>)}</div></>;
}
export function PostPage() {
  const { slug } = useParams(); const { rows, error } = usePosts(`slug=${encodeURIComponent(slug)}`);
  const p = rows?.[0];
  if (!p) return <p role="status">{error || (rows ? 'Page not found.' : 'Loading…')}</p>;
  if (p.kind === 'event') return <EventDetail event={p} />;
  const [back, label] = { story: ['/stories', 'stories'], achievement: ['/achievements', 'achievements'] }[p.kind];
  return <article className="post"><Link to={back}>← All {label}</Link><h2>{p.title}</h2><p><small>{day(p.event_date || p.created_at)}</small>{p.person && <> · <Link to={`/alumni/${p.person.slug}`}>{p.person.name}</Link></>}</p>{p.image_url && <img className="pic" src={p.image_url} alt="" />}{p.body.split(/\n\s*\n/).map((t, i) => <p className="body" key={i}>{t}</p>)}</article>;
}
export function Editor() {
  const [data, setData] = useState(), [editing, setEditing] = useState(null), [message, setMessage] = useState(''), [version, setVersion] = useState(0);
  const [kind, setKind] = useState(''), [poster, setPoster] = useState({ file: null, remove: false }), [busy, setBusy] = useState(false);
  const load = () => call('/admin/posts').then(setData);
  const edit = (p) => { setEditing(p); setKind(p?.kind || ''); setPoster({ file: null, remove: false }); setVersion((v) => v + 1); };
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
  const remove = async (p) => { if (!window.confirm(`Delete “${p.title}”?`)) return; try { await call(`/admin/posts/${p.id}/delete`, {}); await done('Deleted.'); } catch (err) { setMessage(err.message); } };
  if (!data) return <p role="status">{message || 'Loading…'}</p>;
  if (!data.kinds.length) return <p>You do not have permission to edit content.</p>;
  return <><header className="pagehead"><div><h2>{editing ? `Edit ${editing.title}` : 'Create content'}</h2><p>Stories, achievements and events. Drafts stay private until published.</p></div></header><p role="status">{message}</p>
    <form className="panel editor" key={`${editing?.id}-${version}`} onSubmit={submit}>
    <fieldset className="formgrid"><legend>Basic information</legend>
      <label>Type<select name="kind" aria-label="Type" defaultValue={editing?.kind || data.kinds[0]} onChange={(e) => setKind(e.target.value)}>{data.kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>Title<input name="title" aria-label="Title" required minLength={3} maxLength={160} defaultValue={editing?.title} /></label>
      <label className="wide">Text<textarea name="body" aria-label="Text" rows={8} required maxLength={20000} defaultValue={editing?.body} /></label></fieldset>
    {(kind || editing?.kind || data.kinds[0]) === 'event' && <EventFields editing={editing} poster={poster} onPoster={setPoster} />}
    <fieldset className="formgrid"><legend>Publishing</legend>
      <label>Alumni profile link (optional)<input name="alumniSlug" aria-label="Alumni profile link" defaultValue={editing?.person?.slug || ''} /></label>
      <label className="check"><input type="checkbox" name="published" defaultChecked={editing?.published} /> Published</label>
      <label className="check"><input type="checkbox" name="featured" defaultChecked={editing?.featured} /> Featured (shown first)</label></fieldset>
    <div className="actions"><button className="button primary" disabled={busy}>{editing ? 'Save changes' : 'Create'}</button>{editing && <button type="button" className="button" onClick={() => edit(null)}>Cancel</button>}</div></form>
    <h3>All content</h3>{!data.data.length && <p>Nothing here yet.</p>}
    <ul className="rows">{data.data.map((p) => <li key={p.id}>
      {p.kind === 'event' && p.image_url ? <img className="thumb" src={`/api/v1/admin/posts/${p.id}/poster?v=${encodeURIComponent(p.image_url)}`} alt="" /> : <span className="thumb" aria-hidden="true">{p.kind[0].toUpperCase()}</span>}
      <div><strong>{p.title}</strong><small>{[p.kind, p.event_date, p.event_time, p.kind === 'event' && (p.google_form_url ? 'registration link added' : 'no registration link')].filter(Boolean).join(' · ')}</small>
        <span className={p.published ? 'tag on' : 'tag'}>{p.published ? 'Published' : 'Draft'}</span>{p.featured && <span className="tag">Featured</span>}</div>
      <div className="actions">{p.published && <Link className="button" to={`/${p.kind === 'event' ? 'events' : 'stories'}/${p.slug}`}>View</Link>}<button type="button" aria-label={`Edit ${p.title}`} onClick={() => { edit(p); window.scrollTo({ top: 0 }); }}>Edit</button><button type="button" className="danger" aria-label={`Delete ${p.title}`} onClick={() => remove(p)}>Delete</button></div>
      <div className="extra">{p.kind !== 'event' ? <PhotoUpload path={`post/${p.id}`} /> : <Signups id={p.id} />}</div></li>)}</ul></>;
}
