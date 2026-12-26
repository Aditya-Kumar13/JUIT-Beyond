import { DegreeBadge } from './ui.jsx';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { postPath } from './lib/paths.js';
import { linkParts } from './lib/links.js';
export function ProfileView({ a }) {
  const [posts, setPosts] = useState([]);
  useEffect(() => { let live = true; setPosts([]); fetch(`/api/v1/public/posts?alumni=${encodeURIComponent(a.slug)}`).then((r) => r.json()).then((r) => live && setPosts(r.data || [])).catch(() => {}); return () => { live = false; }; }, [a.slug]);
  const work = [a.designation, /^https?:/i.test(a.company || '') ? '' : a.company].filter(Boolean).join(' at ');
  const facts = [['Designation', a.designation], ['Company', a.company], ['Higher studies', a.higher_education], ['JUIT degree', ['BTech', 'MTech', 'PhD'].includes(a.juit_degree_level) && <DegreeBadge value={a.juit_degree_level} />], ['Batch', <Link to={`/batches/${a.graduation_year}`}>{a.graduation_year}</Link>], ['Department', a.department], ['Location', [a.city, a.country].filter(Boolean).join(', ')], ['Industry', a.industry]].filter(([, v]) => v);
  const of = (kind) => a.details.filter((x) => x.kind === kind);
  const years = (x) => (x.start_year || x.end_year) && <small>{x.start_year ? `${x.start_year} to ${x.end_year || 'present'}` : x.end_year}</small>;
  const block = (title, body) => body && <section><h3>{title}</h3>{body}</section>;
  const timeline = (kind) => of(kind).length > 0 && <ol className="timeline">{of(kind).map((x, i) => <li key={i}><strong>{x.title}</strong>{x.organisation && <span>{x.organisation}</span>}{years(x)}</li>)}</ol>;
  const list = (kind) => of(kind).length > 0 && <ul>{of(kind).map((x, i) => { const link = kind === 'link' && linkParts(x); return <li key={i}>{link ? <a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a> : <>{x.title}{x.organisation && `, ${x.organisation}`}</>} {years(x)}</li>; })}</ul>;
  const side = [['Skills', of('skill').length > 0 && <ul className="chips">{of('skill').map((x, i) => <li key={i}>{x.title}</li>)}</ul>], ['Achievements', list('achievement')], ['Certifications', list('certification')], ['Links', list('link')],
    ['Stories', posts.length > 0 && <ul>{posts.map((p) => <li key={p.id}><Link to={postPath(p)}>{p.title}</Link></li>)}</ul>]].filter(([, v]) => v);
  return <article className="profile">
    <header className="phead"><div><h2>{a.full_name}</h2>{work && <p>{work}</p>}</div>{a.linkedin_url?.startsWith('https://') && <a className="linkedin" href={a.linkedin_url} target="_blank" rel="noopener noreferrer">View LinkedIn profile ↗</a>}</header>
    <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className={side.length ? 'pbody two' : 'pbody'}><div>
      {block('About', a.biography && <p>{a.biography}</p>)}
      {block('Experience', timeline('experience'))}{block('Education', timeline('education'))}
      {block('Higher studies', a.higher_education && <p>{a.higher_education}</p>)}
      {!a.biography && !a.higher_education && !of('experience').length && !of('education').length && <p>More about this journey has not been added yet. <Link to="/profile-update">Is this you? Add your details</Link>.</p>}
    </div>{side.length > 0 && <aside>{side.map(([t, v]) => <React.Fragment key={t}>{block(t, v)}</React.Fragment>)}</aside>}</div>
  </article>;
}
export function SelfService({ errors = {} }) {
  return <>{[0, 1, 2].map((i) => <fieldset key={i}><legend>Timeline entry {i + 1} (optional)</legend><select name={`kind${i}`} aria-label="Type"><option value="experience">Career</option><option value="education">Education</option></select><input name={`title${i}`} aria-label="Role or degree" placeholder="Role or degree" maxLength={160} aria-invalid={errors[`title${i}`] ? true : undefined} />{errors[`title${i}`] && <small className="field-error" role="alert">{errors[`title${i}`]}</small>}<input name={`org${i}`} aria-label="Organisation" placeholder="Company or institute" maxLength={160} /><input name={`start${i}`} type="number" aria-label="Start year" placeholder="Start year" min={1950} max={2100} /><input name={`end${i}`} type="number" aria-label="End year" placeholder="End year (blank if current)" min={1950} max={2100} /></fieldset>)}</>;
}
export async function selfServiceData(form) {
  const f = new FormData(form), year = (v) => v ? Number(v) : null;
  return { timeline: [0, 1, 2].filter((i) => f.get(`title${i}`)?.trim()).map((i) => ({ kind: f.get(`kind${i}`), title: f.get(`title${i}`), organisation: f.get(`org${i}`), start_year: year(f.get(`start${i}`)), end_year: year(f.get(`end${i}`)) })) };
}
