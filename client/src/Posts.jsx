import { Signups } from './More.jsx';
import { EventDetail } from './Events.jsx';
import EventFields from './EventFields.jsx';
import { savePoster } from './lib/save-poster.js';
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { StoryArticle } from './Stories.jsx';
import { ImageField } from './ImageField.jsx';
import { AchievementStory } from './Achievements.jsx';
import { postPath } from './lib/paths.js';
import { Empty, Forbidden, Skeleton, StatusBadge, confirmAction } from './ui.jsx';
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
export { usePosts };
export function PostPage() {
  const { slug } = useParams(); const { rows, error } = usePosts(`slug=${encodeURIComponent(slug)}`);
  const p = rows?.[0], { pathname } = useLocation();
  if (!p) return error ? <p role="alert">{error}</p> : rows ? <Empty title="Page not found."><Link className="button" to="/">Go to homepage</Link></Empty> : <Skeleton rows={5} />;
  // Old links (an achievement under /stories, for example) move to the right address.
  if (pathname !== postPath(p)) return <Navigate to={postPath(p)} replace />;
  if (p.kind === 'story') return <StoryArticle post={p} />;
  if (p.kind === 'achievement') return <AchievementStory post={p} />;
  if (p.kind === 'event') return <EventDetail event={p} />;
  return null;
}
export function Editor({ type }) {
  const [data, setData] = useState(), [editing, setEditing] = useState(null), [message, setMessage] = useState(''), [version, setVersion] = useState(0);
  const [kind, setKind] = useState(type || ''), [poster, setPoster] = useState({ file: null, remove: false }), [busy, setBusy] = useState(false);
  const load = () => call('/admin/posts').then(setData);
  const edit = (p) => { setEditing(p); setKind(p?.kind || type || ''); setPoster({ file: null, remove: false }); setVersion((v) => v + 1); };
  useEffect(() => { load().catch((e) => setMessage(e.message)); }, []);
  const done = async (text) => { setMessage(text); edit(null); await load(); window.scrollTo({ top: 0 }); };
  async function submit(e) {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setMessage('');
    try {
      const saved = await call(`/admin/posts${editing ? `/${editing.id}` : ''}`, { eventDate: '', ...d, published: d.published === 'on', featured: d.featured === 'on' });
      try { await savePoster(saved.id, poster); await done('Saved.'); }
      // The item exists now, so keep editing it rather than creating a second copy on retry.
      catch (err) { await load(); setEditing({ ...editing, ...d, id: saved.id, event_date: d.eventDate, event_time: d.eventTime, google_form_url: d.googleFormUrl }); setMessage(`Saved, but: ${err.message}`); }
    } catch (err) { setMessage(err.message); }
    setBusy(false);
  }
  const remove = async (p) => { if (!await confirmAction({ title: `Delete “${p.title}”?`, text: 'This cannot be undone.', confirmLabel: 'Delete', danger: true })) return; try { await call(`/admin/posts/${p.id}/delete`, {}); await done('Deleted.'); } catch (err) { setMessage(err.message); } };
  if (!data) return message ? <p role="alert">{message}</p> : <Skeleton rows={5} label="Loading content" />;
  if (!data.kinds.length || (type && !data.kinds.includes(type))) return <Forbidden />;
  const focused = Boolean(editing) && editing.kind !== 'event';
  const kinds = type ? [type] : data.kinds, items = data.data.filter((p) => !type || p.kind === type);
  return <><header className="pagehead"><div><h2>{editing ? `Editing: ${editing.title}` : 'Create content'}</h2><p>{focused ? 'Save your changes, or cancel to discard them and return to the list.' : 'Stories, achievements and events. Drafts stay private until published.'}</p></div></header><p role="status">{message}</p>
    <form className="panel editor" key={`${editing?.id}-${version}`} onSubmit={submit}>
    <fieldset className="formgrid"><legend>Basic information</legend>
      <label>Type<select name="kind" aria-label="Type" defaultValue={editing?.kind || kinds[0]} onChange={(e) => setKind(e.target.value)}>{(editing ? data.kinds : kinds).map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>Title<input name="title" aria-label="Title" required minLength={3} maxLength={160} defaultValue={editing?.title} /></label>
      <label className="wide">Text<textarea name="body" aria-label="Text" rows={8} required maxLength={20000} defaultValue={editing?.body} /></label></fieldset>
    {(kind || editing?.kind || kinds[0]) === 'event' ? <EventFields editing={editing} poster={poster} onPoster={setPoster} />
      : <ImageField editing={editing} poster={poster} onPoster={setPoster} />}
    <fieldset className="formgrid"><legend>Alumni</legend>
      <label>Alumni profile link (optional)<input name="alumniSlug" aria-label="Alumni profile link" defaultValue={editing?.person?.slug || ''} /></label></fieldset>
    <fieldset className="formgrid"><legend>Publishing</legend>
      <label className="check"><input type="checkbox" name="published" defaultChecked={editing?.published} /> Published</label>
      <label className="check"><input type="checkbox" name="featured" defaultChecked={editing?.featured} /> Featured (shown first)</label></fieldset>
    <div className="actions"><button className="button primary" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create'}</button>{editing && <button type="button" className="button" onClick={() => { edit(null); setMessage(''); window.scrollTo({ top: 0 }); }}>Cancel</button>}</div></form>
    {!focused && <><h3>All content</h3>{!items.length && <Empty title="Nothing here yet." text="Use the form above to create the first one." />}
    <ul className="rows content-list">{items.map((p) => <li key={p.id}>
      {p.image_url ? <img className="thumb" src={`/api/v1/admin/posts/${p.id}/poster?v=${encodeURIComponent(p.image_url)}`} alt={`Image for ${p.title}`} loading="lazy" /> : <span className="thumb" aria-hidden="true">{p.kind[0].toUpperCase()}</span>}
      <div><strong>{p.title}</strong><small>{[p.kind, p.event_date, p.event_time, p.kind === 'event' && (p.google_form_url ? 'registration link added' : 'no registration link')].filter(Boolean).join(' · ')}</small>
        <StatusBadge status={p.published ? 'published' : 'unpublished'} />{p.featured && <span className="tag">Featured</span>}{p.image_url && data.data.filter((o) => o.image_url === p.image_url).length > 1 && <small>This image file is also used by another item.</small>}</div>
      <div className="actions">{p.published && <Link className="button" to={postPath(p)}>View</Link>}<button type="button" aria-label={`Edit ${p.title}`} onClick={() => { edit(p); window.scrollTo({ top: 0 }); }}>Edit</button><button type="button" className="danger" aria-label={`Delete ${p.title}`} onClick={() => remove(p)}>Delete</button></div>
      {p.kind === 'event' && <div className="extra"><Signups id={p.id} /></div>}</li>)}</ul></>}</>;
}
