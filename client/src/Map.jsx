import { DegreeBadge } from './ui.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { createMap, getJson, tip } from './mapBase.js';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { DeptSelect } from './Extras.jsx';
const shades = ['#efece3', '#d3dee5', '#a8c1d4', '#6f9bbc', '#397ead'];
const pin = (count, cls, size) => L.divIcon({ html: `<span>${Number(count)}</span>`, className: `pin ${cls}`, iconSize: [size, size] });
const empty = { batch: '', company: '', industry: '', department: '' };
export default function AlumniMap() {
  const box = useRef(null), map = useRef(null), layers = useRef({}), shapes = useRef(null), filterRef = useRef(empty), request = useRef(0);
  const [geoError, setGeoError] = useState(false), [geoTry, setGeoTry] = useState(0);
  const fitted = useRef([]);
  const [scope, setScope] = useState('world'), [filter, setFilter] = useState(empty), [find, setFind] = useState(''), [raw, setData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [summary, setSummary] = useState(null);
  const [sel, setSel] = useState(null), [people, setPeople] = useState(null), [zoom, setZoom] = useState(2), [geo, setGeo] = useState(null);
  filterRef.current = filter;
  const data = raw && raw.scope === scope ? raw : null; // never mix the world data with the India view
  const q = find.trim().toLowerCase(), has = (...texts) => !q || texts.some((t) => (t || '').toLowerCase().includes(q));

  useEffect(() => {
    const m = createMap(box.current, { minZoom: 0 });
    layers.current = { countries: L.layerGroup(), states: L.layerGroup().addTo(m), cities: L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45, iconCreateFunction: (c) => pin(c.getAllChildMarkers().reduce((n, x) => n + x.options.count, 0), 'cluster', 42) }).addTo(m) };
    layers.current.countries.addTo(m); map.current = m; m.on('zoomend', () => setZoom(m.getZoom()));
    const resize = new ResizeObserver(() => m.invalidateSize()); resize.observe(box.current);
    return () => { resize.disconnect(); m.remove(); };
  }, []);
  // Its own error and attempt counter, so a retry repeats this request and a data reload cannot hide the failure.
  useEffect(() => {
    setGeoError(false);
    if (scope !== 'india' || geo) return;
    let live = true;
    getJson('/india-states.geojson').then((g) => live && setGeo(g)).catch(() => live && setGeoError(true));
    return () => { live = false; };
  }, [scope, geo, geoTry]);

  useEffect(() => {
    const ctl = new AbortController(), timer = setTimeout(() => {
      setLoading(true); setError('');
      getJson(`/api/v1/public/maps/${scope}?${new URLSearchParams(filter)}`, ctl.signal).then((r) => { setData({ ...r, scope }); setLoading(false); }).catch((e) => { if (e.name !== 'AbortError') { setError(e.message); setLoading(false); } });
    }, 300);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [scope, filter, retry]);
  // The headline figures come from the first unfiltered world response, so no extra request is made.
  useEffect(() => { if (!summary && raw?.scope === 'world' && !Object.values(filter).some(Boolean)) setSummary(raw); }, [raw]);
  useEffect(() => { request.current++; setSel(null); setPeople(null); }, [scope, filter]);

  async function choose(next, page = 1) {
    if (page === 1) { setSel(next); setPeople({ rows: [], total: 0, loading: true }); }
    const id = ++request.current;
    const params = new URLSearchParams({ ...filterRef.current, type: next.type, ...(next.code && { code: next.code }), ...(next.city && { city: next.city }), ...(next.stateCode && { stateCode: next.stateCode }), ...(next.state && { state: next.state }), page });
    try {
      const r = await getJson(`/api/v1/public/map-alumni?${params}`);
      if (id === request.current) setPeople((p) => ({ rows: page === 1 ? r.data : [...p.rows, ...r.data], total: r.total, page, loading: false }));
    } catch { if (id === request.current) setPeople({ rows: [], total: 0, error: true }); }
  }
  const pick = {
    country: (c) => choose({ type: 'country', code: c.code, label: c.name, count: c.count }),
    state: (s) => choose({ type: 'state', state: s.name, label: s.name, count: s.count }),
    city: (c, parent) => choose({ parent, type: 'city', code: c.code, city: c.name, stateCode: c.stateCode, label: cityLabel(c), count: c.count }),
  };

  const twins = new Set((data?.cities ?? []).map((c) => `${c.code}|${c.name}`).filter((k, i, all) => all.indexOf(k) !== i));
  const cityLabel = (c) => [c.name, twins.has(`${c.code}|${c.name}`) && c.stateName, c.country].filter(Boolean).join(', ');

  useEffect(() => {
    const m = map.current, L_ = layers.current; if (!m || !data) return;
    L_.cities.clearLayers(); L_.countries.clearLayers(); L_.states.clearLayers();
    const sized = (n, list) => Math.round(26 + 30 * Math.sqrt(n / Math.max(1, ...list.map((x) => x.count))));
    const cities = data.cities.filter((c) => has(c.name, c.country, c.state)), points = [];
    for (const c of cities) { const k = L.marker([c.lat, c.lng], { icon: pin(c.count, 'city', sized(c.count, data.cities)), count: c.count, title: `${cityLabel(c)}: ${c.count} alumni` }); k.bindTooltip(tip(`${cityLabel(c)}: ${c.count}`)); k.on('click', () => pick.city(c)); L_.cities.addLayer(k); points.push([c.lat, c.lng]); }
    if (scope === 'world' && zoom < 4) {
      m.removeLayer(L_.cities);
      for (const c of data.countries.filter((c) => has(c.name))) { const size = sized(c.count, data.countries), k = L.marker([c.lat, c.lng], { icon: pin(c.count, 'country', size), title: `${c.name}: ${c.count} alumni` }); k.bindTooltip(tip(`${c.name}: ${c.count}`)); k.on('click', () => pick.country(c)); L_.countries.addLayer(k); points.push([c.lat, c.lng]); }
    } else if (!m.hasLayer(L_.cities)) m.addLayer(L_.cities);
    if (scope === 'india' && geo) {
      const counts = Object.fromEntries(data.states.map((s) => [s.name, s])), max = Math.max(1, ...data.states.map((s) => s.count));
      L.geoJSON(geo, {
        style: (f) => { const n = counts[f.properties.st_nm]?.count || 0, dim = q && !has(f.properties.st_nm); return { weight: 1, color: '#4a5670', fillColor: shades[n ? Math.min(4, 1 + Math.floor((n / max) * 3.99)) : 0], fillOpacity: dim ? 0.25 : 0.85, opacity: dim ? 0.4 : 1 }; },
        onEachFeature: (f, layer) => { const name = f.properties.st_nm, s = counts[name]; layer.bindTooltip(tip(`${name}: ${s?.count || 0} alumni`), { sticky: true }); layer.on('click', () => s ? pick.state(s) : (request.current++, setSel({ type: 'state', label: name, count: 0 }), setPeople({ rows: [], total: 0 }))); if (q && has(name)) points.push(...[layer.getBounds().getCenter()].map((c) => [c.lat, c.lng])); },
      }).addTo(L_.states);
    }
    // Move the view only for new results, a new area or a new search. Crossing the zoom level that
    // swaps country and city markers redraws them but leaves the view where the person put it.
    const view = [data, geo, scope, q];
    if (view.every((v, i) => v === fitted.current[i])) return;
    fitted.current = view;
    if (!q) m.fitBounds(scope === 'india' ? [[6, 68], [37.5, 97.5]] : [[-50, -140], [70, 150]], { animate: false });
    else if (points.length) m.fitBounds(points, { maxZoom: 7, padding: [40, 40] });
  }, [data, geo, scope, q, zoom < 4]);

  const places = data ? (scope === 'india' ? data.states : data.countries) : [], listed = places.filter((p) => has(p.name));
  const topCities = sel && data ? data.cities.filter((c) => sel.type === 'country' ? c.code === sel.code : sel.type === 'state' ? c.state === sel.state : false).slice(0, 8) : [];
  const set = (k, v) => setFilter({ ...filter, [k]: v });
  const field = (label, k, props) => <label>{label}<input value={filter[k]} onChange={(e) => set(k, e.target.value)} {...props} /></label>;
  return <><header className="atlas-head"><div><p className="label">The JUIT global network</p><h1>Our community, across the world.</h1><p>Explore the destinations, cities and communities connected to JUIT.</p></div>
    {summary && <dl>{[['Countries', summary.countries.length], ['Cities', summary.cities.length], ['Alumni mapped', summary.total - summary.unresolved]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</header>
    <div className="atlas-bar"><div className="segment" role="group" aria-label="Map area">{[['world', 'World'], ['india', 'India']].map(([k, t]) => <button key={k} aria-pressed={scope === k} onClick={() => setScope(k)}>{t}</button>)}</div>
      <label className="search">Location search<input type="search" placeholder="Country, state or city" value={find} onChange={(e) => setFind(e.target.value)} /></label></div>
    <div className="atlas-filters">{field('Graduation batch', 'batch', { placeholder: 'Any year', inputMode: 'numeric', maxLength: 4 })}<DeptSelect value={filter.department} onChange={(e) => set('department', e.target.value)} />{field('Company', 'company', { placeholder: 'Any company' })}{field('Industry', 'industry', { placeholder: 'Any industry' })}<button type="button" className="atlas-clear" onClick={() => { setFilter(empty); setFind(''); }}>Clear filters</button></div>
    <div className="mapwrap"><div className="mapbox"><div ref={box} className="mapview" role="application" aria-label="Alumni map" />
      {loading && <p className="maptag" role="status">Loading alumni locations…</p>}
      {(error || geoError) && <div className="maptag" role="alert"><p>{error || 'Could not load the state boundaries.'}</p><button className="button" onClick={() => { if (error) setRetry(retry + 1); if (geoError) setGeoTry(geoTry + 1); }}>Try again</button></div>}
      {!loading && !error && data?.total === 0 && <div className="maptag"><p>No alumni match these filters yet.</p><button className="button" onClick={() => { setFilter(empty); setFind(''); }}>Clear filters</button></div>}</div>
      <aside className="mappanel" aria-live="polite">
        {sel ? <><button className="button" onClick={() => { if (sel.parent) choose(sel.parent); else { request.current++; setSel(null); setPeople(null); } }}>← {sel.parent ? sel.parent.label : `All ${scope === 'india' ? 'states' : 'countries'}`}</button><h2>{sel.label}</h2><p>{sel.count} {sel.count === 1 ? 'alumnus' : 'alumni'}</p>
          {topCities.length > 0 && <><h3>Cities</h3><ul className="places">{topCities.map((c) => <li key={`${c.code}|${c.stateCode}|${c.name}`}><button type="button" className="linklike" onClick={() => pick.city(c, sel)}><span>{twins.has(`${c.code}|${c.name}`) && c.stateName ? `${c.name}, ${c.stateName}` : c.name}</span> <b>{c.count}</b></button></li>)}</ul></>}
          <h3>Alumni</h3>{people?.loading && <p role="status">Loading…</p>}{people?.error && <p role="alert">Could not load the list.</p>}{people && !people.loading && !people.error && !people.rows.length && <p>No public profiles here yet.</p>}
          <ul className="people">{people?.rows.map((a) => { const company = /^https?:/i.test(a.company || '') ? '' : a.company, place = [a.city, a.country].filter(Boolean).join(', '); return <li key={a.slug}>
            <div className="chips"><span>Batch {a.graduation_year}</span><DegreeBadge value={a.juit_degree_level} />{a.department && <span>{a.department}</span>}</div>
            <h4>{a.full_name}</h4>
            {a.designation && <p className="role">{a.designation}</p>}{company && <p className="company">{company}</p>}
            {place && <p className="place"><svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.800 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>{place}</p>}
            <div className="cardactions"><Link className="view" to={`/alumni/${a.slug}`} aria-label={`View profile of ${a.full_name}`}>View profile</Link>{a.linkedin_url?.startsWith('https://') && <a href={a.linkedin_url} target="_blank" rel="noopener noreferrer" aria-label={`LinkedIn profile of ${a.full_name}`}>LinkedIn ↗</a>}</div></li>; })}</ul>
          {people && people.rows.length < people.total && <button className="button" onClick={() => choose(sel, people.page + 1)}>Show more ({people.total - people.rows.length} left)</button>}</>
          : <><h2>{scope === 'india' ? 'States and union territories' : 'Countries'}</h2>{data && <p>{data.total} alumni with a public profile{data.unresolved > 0 && `, ${data.unresolved} without a recognised location`}.</p>}
            {data && !listed.length && !loading && <p>Nothing matches “{find}”.</p>}
            <ul className="places">{listed.map((p) => <li key={p.code}><button type="button" className="linklike" onClick={() => (scope === 'india' ? pick.state(p) : pick.country(p))}><span>{p.name}</span> <b>{p.count}</b></button></li>)}</ul></>}
        <p><small>Alumni are shown by city only, using public profiles with consent.</small></p></aside></div></>;
}
