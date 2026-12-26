import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { createMap, getJson, tip } from './mapBase.js';

export default function MapPreview() {
  const box = useRef(null), [data, setData] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    getJson('/api/v1/public/maps/world', ctl.signal).then(setData).catch((e) => e.name !== 'AbortError' && setFailed(true));
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    const map = createMap(box.current, { minZoom: 0, zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false });
    const fit = () => { map.invalidateSize(); map.fitBounds([[-42, -125], [62, 150]], { animate: false }); };
    const resize = new ResizeObserver(fit); resize.observe(box.current); fit();
    const max = Math.max(1, ...(data?.cities ?? []).map((c) => c.count));
    for (const c of data?.cities ?? []) L.circleMarker([c.lat, c.lng], { radius: 4 + 10 * Math.sqrt(c.count / max), color: '#f8f7f2', weight: 1.5, fillColor: '#17243d', fillOpacity: 0.9 }).bindTooltip(tip(`${c.name}, ${c.country}: ${c.count}`)).addTo(map);
    return () => { resize.disconnect(); map.remove(); };
  }, [data]);
  const mapped = data ? data.total - data.unresolved : 0;
  return <figure className="preview"><div ref={box} className="preview-map" aria-label="World map of alumni cities" />
    <figcaption role="status">{failed ? 'Alumni locations could not be loaded right now.' : !data ? 'Loading locations…' : !mapped ? 'No alumni locations have been published yet.' : [[data.countries.length, 'country', 'countries'], [data.cities.length, 'city', 'cities'], [mapped, 'alumnus mapped', 'alumni mapped']].map(([n, one, many]) => <span key={many}><b>{n}</b> {n === 1 ? one : many}</span>)}</figcaption></figure>;
}
