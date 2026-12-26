import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePosts } from './Posts.jsx';
import { postPath } from './lib/paths.js';
import { Crumbs, Empty, Skeleton, Button, Field } from './ui.jsx';

const when = (p) => new Date(p.event_date || p.created_at);
const day = (p) => when(p).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const intro = (text, n) => (text.length > n ? `${text.slice(0, n).trimEnd()}…` : text);

// A missing or broken photograph becomes a designed plate, never a broken image.
export function Picture({ post, eager }) {
  const [broken, setBroken] = useState(false);
  return <div className="ach-pic">{post.image_url && !broken
    ? <img src={post.image_url} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(true)} />
    : <div className="ach-plate" aria-hidden="true"><img src="/logos/juit.png" alt="" /><small>{when(post).getFullYear()}</small></div>}</div>;
}

// Text comes first in every row. The stylesheet flips the image to the left on even rows.
function Row({ post }) {
  return <Link className="card ach-row" to={postPath(post)}>
    <div className="ach-text"><small>{day(post)}</small>
      <h3>{post.title}</h3>
      {post.person && <b>{post.person.name}</b>}
      <p>{intro(post.body, 190)}</p>
      <em>Read the story <i aria-hidden="true">→</i></em></div>
    <Picture post={post} />
  </Link>;
}

const Rows = ({ posts }) => <div className="ach-rows">{posts.map((p) => <Row key={p.id} post={p} />)}</div>;

export default function Achievements() {
  const { rows, error } = usePosts('kind=achievement');
  const [q, setQ] = useState(''), [year, setYear] = useState('');
  const years = [...new Set((rows || []).map((p) => when(p).getFullYear()))].sort((a, b) => b - a);
  const shown = (rows || []).filter((p) => `${p.title} ${p.body} ${p.person?.name || ''}`.toLowerCase().includes(q.trim().toLowerCase()) && (!year || String(when(p).getFullYear()) === year));
  const clear = () => { setQ(''); setYear(''); };
  return <main className="ach">
    <header className="ach-hero">
      <div><p className="ach-kicker">Achievements</p><h1>Great journeys begin at Waknaghat.</h1>
        <p>From the hills of Waknaghat to milestones around the world. Celebrating the people who carry the JUIT spirit forward.</p></div>
      <img className="hero-art" src="/images/night.webp" alt="The JUIT campus at dusk" />
    </header>
    {!rows ? (error ? <Empty title="We could not load the achievements." text={error}><Button onClick={() => window.location.reload()}>Try again</Button></Empty> : <Skeleton rows={4} />)
      : !rows.length ? <Empty title="No achievements published yet." text="Awards, research and career milestones appear here after review."><Link className="button" to="/profile-update">Add to your profile</Link></Empty>
      : <>
        <div className="ach-filters">
          <Field label="Search" type="search" placeholder="Title, story or alumni name" value={q} onChange={(e) => setQ(e.target.value)} />
          <Field label="Year" as="select" value={year} onChange={(e) => setYear(e.target.value)}><option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</Field>
        </div>
        {!shown.length ? <Empty title="No matches." text="No achievement matches this search and year."><Button onClick={clear}>Clear filters</Button></Empty> : <>
          <Rows posts={shown} />
        </>}
      </>}
  </main>;
}

export function AchievementStory({ post }) {
  const { rows } = usePosts('kind=achievement'), [copied, setCopied] = useState('');
  const [first, ...rest] = post.body.split(/\n\s*\n/);
  const related = (rows || []).filter((p) => p.id !== post.id).slice(0, 3);
  const copy = () => Promise.resolve(navigator.clipboard?.writeText(window.location.href) ?? Promise.reject()).then(() => setCopied('Link copied'), () => setCopied('Copy the address from your browser'));
  return <div className="ach">
    <article className="ach-story">
      <Crumbs items={[['Home', '/'], ['Achievements', '/achievements'], [post.title]]} />
      <header>
        <p className="ach-kicker">Alumni achievement</p>
        <h1>{post.title}</h1>
        <p className="ach-by">{post.person && <><Link to={`/alumni/${post.person.slug}`}>{post.person.name}</Link>{post.person.batch && <span>Batch {post.person.batch}</span>}</>}<span>{day(post)}</span></p>
      </header>
      <Picture post={post} eager />
      <div className="ach-body">{[first, ...rest].map((t, i) => <p key={i} className={i ? undefined : 'ach-lead'}>{t}</p>)}</div>
      <footer>{post.person && <Link to={`/alumni/${post.person.slug}`}>View {post.person.name}’s profile</Link>}<Button onClick={copy}>Copy link</Button><span role="status">{copied}</span><Link to="/achievements">← Back to achievements</Link></footer>
    </article>
    {related.length > 0 && <section><h2>More achievements</h2><Rows posts={related} /></section>}
  </div>;
}
