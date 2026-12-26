import { DegreeBadge } from './ui.jsx';
// State-by-state directory. Counts and names come from the public map API, which returns published, consented profiles only.
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from './ui.jsx';

const get = (url) => fetch(url).then((r) => r.ok ? r.json() : Promise.reject());
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export default function States() {
  const [data, setData] = useState(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(''), [people, setPeople] = useState(null), [all, setAll] = useState(false);
  const request = useRef(0), heading = useRef(null), buttons = useRef({}), last = useRef('');
  useEffect(() => { setFailed(false); get('/api/v1/public/maps/india').then(setData).catch(() => setFailed(true)); }, [attempt]);

  async function load(name, page = 1) {
    const id = ++request.current;
    setPeople((p) => ({ rows: page === 1 ? [] : p.rows, total: page === 1 ? 0 : p.total, page, loading: true }));
    try {
      const r = await get(`/api/v1/public/map-alumni?${new URLSearchParams({ type: 'state', state: name, page })}`);
      if (id === request.current) setPeople((p) => ({ rows: page === 1 ? r.data : [...p.rows, ...r.data], total: r.total, page, loading: false }));
    } catch { if (id === request.current) setPeople((p) => ({ ...p, loading: false, error: true })); }
  }
  const pick = (name) => { setState(name); last.current = name; load(name); };
  const back = () => { request.current++; setState(''); setPeople(null); };
  useEffect(() => { if (state) heading.current?.focus(); else buttons.current[last.current]?.focus(); }, [state]);

  const counts = Object.fromEntries((data?.states ?? []).map((s) => [s.name, s.count]));
  const names = data?.allStates ?? Object.keys(counts);
  const filled = names.filter((n) => counts[n]).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  const shown = all ? [...filled, ...names.filter((n) => !counts[n])] : filled;
  const max = Math.max(1, ...Object.values(counts));

  return <section className="states" aria-labelledby="states-title">
    <header><h2 id="states-title">Alumni by state</h2><p>Choose a state to meet the people there.</p></header>
    {failed ? <div role="alert" className="empty"><p>The state list could not be loaded.</p><button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>
      : !data ? <Skeleton rows={4} label="Loading states" /> : <div className={`states-layout ${state ? 'picked' : ''}`}>
        <div className="state-side">
          {!filled.length && <p>No alumni in India have a public profile yet.</p>}
          <ul className="state-list">{shown.map((n) => <li key={n}><button type="button" ref={(el) => { buttons.current[n] = el; }} aria-pressed={state === n} onClick={() => pick(n)} style={{ '--share': `${((counts[n] || 0) / max) * 100}%` }}>
            <span>{n}</span><b>{counts[n] || 0}<span className="sr-only"> alumni</span></b></button></li>)}</ul>
          {names.length > filled.length && <button type="button" className="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide states with no alumni' : `Show all ${names.length} states and union territories`}</button>}
        </div>
        {state ? <div className="state-results" aria-live="polite">
          <button type="button" className="small" onClick={back}>← All states</button>
          <h3 tabIndex={-1} ref={heading}>{state}</h3>
          {!people?.loading && !people?.error && <p>{people?.total || 0} {people?.total === 1 ? 'alumnus' : 'alumni'}</p>}
          <ul className="people">{people?.rows.map((a) => <li key={a.slug}><Link to={`/alumni/${a.slug}`}>
            <span className="monogram" aria-hidden="true">{initials(a.full_name)}</span>
            <span className="who"><strong>{a.full_name}</strong>
              <span>{[a.department, `Batch ${a.graduation_year}`].filter(Boolean).join(' · ')}</span><DegreeBadge value={a.juit_degree_level} />
              {(a.designation || a.company || a.city) && <small>{[a.designation, a.company, a.city].filter(Boolean).join(' · ')}</small>}</span></Link></li>)}</ul>
          {people?.loading && <p role="status">Loading alumni…</p>}
          {people?.error && <div role="alert"><p>Could not load the alumni list.</p><button type="button" className="small" onClick={() => load(state, people.page)}>Try again</button></div>}
          {people && !people.loading && !people.error && !people.rows.length && <p>No public profiles in {state} yet.</p>}
          {people && !people.loading && people.rows.length < people.total && <button type="button" className="button" onClick={() => load(state, people.page + 1)}>Show more ({people.total - people.rows.length} left)</button>}
        </div> : <p className="state-hint">Select a state from the list to see its alumni.</p>}
      </div>}
  </section>;
}
