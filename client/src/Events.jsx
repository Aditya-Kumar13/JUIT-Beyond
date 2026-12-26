import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from './ui.jsx';
import { dateParts, isUpcoming, registrationUrl, splitEvents, today } from './lib/events.js';

export function DateBlock({ event }) {
  const d = dateParts(event.event_date, event.event_time);
  if (!d) return null;
  return <time className="date-block" dateTime={event.event_date} aria-label={[d.long, d.time].filter(Boolean).join(', ')}>
    <span className="day">{d.day}</span><span className="month">{d.month}</span><span className="year-time">{[d.year, d.time].filter(Boolean).join(' · ')}</span>
  </time>;
}

export function Poster({ event }) {
  const [broken, setBroken] = useState(false);
  if (event.image_url && !broken) return <img className="poster" src={event.image_url} alt={`Poster for ${event.title}`} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
  return <div className="poster poster-none" aria-hidden="true"><span>JUIT</span><small>Waknaghat</small></div>;
}

const Register = ({ event }) => {
  const url = registrationUrl(event);
  return url ? <a className="button accent" href={url} target="_blank" rel="noopener noreferrer">Register for Event<span className="sr-only"> (opens a Google Form in a new tab)</span></a> : null;
};

export default function EventList() {
  const [rows, setRows] = useState(null), [failed, setFailed] = useState(false), [show, setShow] = useState('upcoming'), [attempt, setAttempt] = useState(0);
  useEffect(() => { setFailed(false); fetch('/api/v1/public/posts?kind=event').then((r) => r.ok ? r.json() : Promise.reject()).then((r) => setRows(r.data)).catch(() => setFailed(true)); }, [attempt]);
  if (failed) return <div role="alert" className="empty"><p>Events could not be loaded.</p><button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>;
  if (!rows) return <Skeleton rows={4} label="Loading events" />;
  const groups = splitEvents(rows), list = groups[show];
  return <div className="events">
    <div className="filters" role="group" aria-label="Filter events">
      {[['upcoming', 'Upcoming'], ['past', 'Past']].map(([k, label]) => <button type="button" key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{label} <span>{groups[k].length}</span></button>)}
    </div>
    {!list.length && <div className="empty"><h2>{show === 'upcoming' ? 'No upcoming events yet.' : 'No past events yet.'}</h2><p>Published reunions and gatherings will be listed here.</p></div>}
    {list.map((e, i) => <article key={e.id} className={`ev ${i === 0 && show === 'upcoming' ? 'ev-lead' : ''}`}>
      <DateBlock event={e} />
      <div className="ev-body">
        {e.category && <p className="ev-category">{e.category}</p>}
        <h2><Link to={`/events/${e.slug}`}>{e.title}</Link></h2>
        {e.location && <p className="ev-venue">{e.location}</p>}
        <p className="ev-text">{e.body.length > 180 ? `${e.body.slice(0, 180).trimEnd()}…` : e.body}</p>
        <div className="ev-actions"><Link className="button" to={`/events/${e.slug}`}>View Event<span className="sr-only">: {e.title}</span></Link><Register event={e} /></div>
      </div>
      <Link className="ev-poster" to={`/events/${e.slug}`} tabIndex={-1} aria-hidden="true"><Poster event={e} /></Link>
    </article>)}
  </div>;
}

export function EventDetail({ event }) {
  return <article className="ev-detail">
    <Link className="back" to="/events">← All events</Link>
    <header><DateBlock event={event} /><div>
      <p className="ev-category">{[event.category, isUpcoming(event, today()) ? 'Upcoming' : 'Completed'].filter(Boolean).join(' · ')}</p>
      <h1>{event.title}</h1>
      {event.location && <p className="ev-venue">{event.location}</p>}
      <Register event={event} />
    </div></header>
    <div className="ev-columns">
      <Poster event={event} />
      <div>{event.body.split(/\n\s*\n/).map((t, i) => <p className="body" key={i}>{t}</p>)}</div>
    </div>
  </article>;
}
