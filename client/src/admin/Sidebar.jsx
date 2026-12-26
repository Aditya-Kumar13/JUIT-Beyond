import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../Icons.jsx';
import { isActive, visibleGroups } from './nav.js';

const read = () => { try { return localStorage.getItem('admin-nav') === 'min'; } catch { return false; } };
const save = (min) => { try { localStorage.setItem('admin-nav', min ? 'min' : ''); } catch { /* storage blocked: the choice lasts for this visit */ } };

function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query), update = () => setMatch(list.matches);
    update(); list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return match;
}

function Items({ me, location, rail, onPick }) {
  const [tip, setTip] = useState(null);
  const show = (label) => (e) => { if (!rail) return; const r = e.currentTarget.getBoundingClientRect(); setTip({ label, top: r.top + r.height / 2, left: r.right + 10 }); };
  const hide = () => setTip(null);
  return <>
    {visibleGroups(me).map((g) => <div className="side-group" key={g.label} role="group" aria-label={g.label}>
      <p className="side-label" aria-hidden="true">{g.label}</p>
      <ul>{g.items.map((i) => { const on = isActive(i.to, location); return <li key={i.to}>
        <Link className={`side-link ${on ? 'active' : ''}`} to={i.to} aria-current={on ? 'page' : undefined} aria-label={i.label} onClick={() => { hide(); onPick?.(); }} onMouseEnter={show(i.label)} onMouseLeave={hide} onFocus={show(i.label)} onBlur={hide}>
          <Icon name={i.icon} /><span className="side-text">{i.label}</span></Link></li>; })}</ul>
    </div>)}
    {rail && tip && <span className="side-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>{tip.label}</span>}
  </>;
}

// Phones: a modal drawer. A native modal dialog keeps focus inside and closes on Escape.
function Drawer({ me, location }) {
  const [state, setState] = useState('closed'), dialog = useRef(null), timer = useRef(0);
  const open = () => { clearTimeout(timer.current); setState('open'); };
  const close = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setState('closed');
    setState('closing'); timer.current = setTimeout(() => setState('closed'), 180);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (state !== 'closed') close(); }, [location.pathname, location.search, location.hash]);
  const shown = state !== 'closed';
  useEffect(() => {
    if (!shown) return;
    const node = dialog.current, before = document.body.style.overflow;
    node.showModal(); document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; if (node.open) node.close(); };
  }, [shown]);
  return <div className="side-bar">
    <button type="button" className="linklike side-open" aria-haspopup="dialog" aria-expanded={shown} onClick={open}><Icon name="menu" /> Admin menu</button>
    {shown && <dialog ref={dialog} className={`side-drawer ${state}`} aria-label="Administration menu" onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === e.currentTarget && close()}>
      <nav aria-label="Administration">
        <button type="button" className="linklike side-toggle" onClick={close}><Icon name="close" /><span className="side-text">Close</span></button>
        <Items me={me} location={location} onPick={close} />
      </nav></dialog>}
  </div>;
}

export default function Sidebar({ me }) {
  const location = useLocation();
  const phone = useMedia('(max-width: 767px)'), tablet = useMedia('(max-width: 1024px)');
  const [min, setMin] = useState(read);
  if (phone) return <Drawer me={me} location={location} />;
  const rail = tablet || min;
  return <aside className={`side ${rail ? 'min' : ''}`}><nav aria-label="Administration">
    {!tablet && <button type="button" className="linklike side-toggle" aria-expanded={!min} aria-label={min ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => { setMin(!min); save(!min); }}><Icon name={min ? 'expand' : 'collapse'} /><span className="side-text">Collapse</span></button>}
    <Items me={me} location={location} rail={rail} />
  </nav></aside>;
}
