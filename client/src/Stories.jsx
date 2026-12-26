import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePosts } from './Posts.jsx';
import { Picture } from './Achievements.jsx';
import { postPath } from './lib/paths.js';
import { Crumbs, Empty, Skeleton, Button, Field } from './ui.jsx';

const when = (p) => new Date(p.event_date || p.created_at);
const day = (p) => when(p).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const excerpt = (text) => (text.length > 160 ? `${text.slice(0, 160).trimEnd()}…` : text);

const Grid = ({ posts }) => <div className="story-grid">{posts.map((p) => <Link className="card story-card" key={p.id} to={postPath(p)}>
  <Picture post={p} />
  <small>{day(p)}{p.person && ` · ${p.person.name}`}</small>
  <h3>{p.title}</h3><p>{excerpt(p.body)}</p><em>Read story →</em></Link>)}</div>;

export default function Stories() {
  const { rows, error } = usePosts('kind=story');
  const [q, setQ] = useState(''), [year, setYear] = useState('');
  const years = [...new Set((rows || []).map((p) => when(p).getFullYear()))].sort((a, b) => b - a);
  const shown = (rows || []).filter((p) => `${p.title} ${p.body} ${p.person?.name || ''}`.toLowerCase().includes(q.trim().toLowerCase()) && (!year || String(when(p).getFullYear()) === year));
  return <main className="ach">
    <header className="story-hero">
      <img src="/images/roads.webp" alt="Roads winding through the JUIT campus" />
      <div><p className="ach-kicker">Stories</p><h1>The roads we took from here.</h1><p>Journeys, memories and turning points from the JUIT community.</p></div>
    </header>
    {!rows ? (error ? <Empty title="We could not load the stories." text={error}><Button onClick={() => window.location.reload()}>Try again</Button></Empty> : <Skeleton rows={4} />)
      : !rows.length ? <Empty title="Your journey is part of our story." text="Share your experiences, milestones and memories with the JUIT community."><Link className="button" to="/profile-update#journey">Share your journey</Link></Empty>
      : <>
        <div className="ach-filters">
          <Field label="Search" type="search" placeholder="Title, story or alumni name" value={q} onChange={(e) => setQ(e.target.value)} />
          <Field label="Year" as="select" value={year} onChange={(e) => setYear(e.target.value)}><option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</Field>
        </div>
        {shown.length ? <Grid posts={shown} /> : <Empty title="No matches." text="No story matches this search and year."><Button onClick={() => { setQ(''); setYear(''); }}>Clear filters</Button></Empty>}
      </>}
  </main>;
}

export function StoryArticle({ post }) {
  const { rows } = usePosts('kind=story'), [copied, setCopied] = useState('');
  const related = (rows || []).filter((p) => p.id !== post.id).slice(0, 3);
  const copy = () => Promise.resolve(navigator.clipboard?.writeText(window.location.href) ?? Promise.reject()).then(() => setCopied('Link copied'), () => setCopied('Copy the address from your browser'));
  return <div className="ach">
    <article className="story">
      <Crumbs items={[['Home', '/'], ['Stories', '/stories'], [post.title]]} />
      <header><h1>{post.title}</h1><p>{post.person && <>By <Link to={`/alumni/${post.person.slug}`}>{post.person.name}</Link>{post.person.batch && `, Batch ${post.person.batch}`} · </>}{day(post)}</p></header>
      {post.image_url && <Picture post={post} eager />}
      {post.body.split(/\n\s*\n/).map((t, i) => <p className="body" key={i}>{t}</p>)}
      <footer><Link to="/stories">← All stories</Link><Button onClick={copy}>Copy link</Button><span role="status">{copied}</span></footer>
    </article>
    {related.length > 0 && <section><h2>More stories</h2><Grid posts={related} /></section>}
  </div>;
}
