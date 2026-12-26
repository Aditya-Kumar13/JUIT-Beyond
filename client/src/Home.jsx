import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import CountUp from './CountUp.jsx';
import { Empty, Skeleton } from './ui.jsx';

const get = (url) => fetch(url).then((r) => r.ok ? r.json() : Promise.reject());
const img = (name, alt, props) => <img src={`/images/${name}`} alt={alt} loading="lazy" decoding="async" {...props} />;

class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p>The map could not load. <Link to="/map">Try the map page</Link>.</p> : this.props.children; }
}

const MapPreview = React.lazy(() => import('./MapPreview.jsx'));

// The label is drawn twice: the second copy sits on the fill and is revealed with it, so contrast holds mid-animation.
function Cta({ to, primary, children }) {
  const face = <>{children}<i aria-hidden="true">→</i></>;
  return <Link className={`rcta ${primary ? 'rcta-primary' : ''}`} to={to}><span className="face">{face}</span><span className="face wipe" aria-hidden="true">{face}</span></Link>;
}

export function HomeSections() {
  const [stats, setStats] = useState(null), [near, setNear] = useState(false), [zoom, setZoom] = useState(null), mapBox = useRef(null), dialog = useRef(null);
  useEffect(() => { get('/api/v1/public/stats').then(setStats).catch(() => setStats(false)); }, []);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); seen.disconnect(); } }, { rootMargin: '300px' });
    seen.observe(mapBox.current); return () => seen.disconnect();
  }, []);
  useEffect(() => { if (zoom) dialog.current.showModal(); }, [zoom]);
  const counts = [['alumni', 'Alumni listed'], ['batches', 'Batches'], ['countries', 'Countries'], ['companies', 'Organisations']];
  const ways = [['/alumni', 'Explore alumni', 'Find people through searchable profiles.'], ['/batches', 'Browse batches', 'Pick a graduating year and find your batchmates.'], ['/departments', 'Explore departments', 'See alumni by academic department.'], ['/alumni', 'Professional network', 'Search approved designations and organisations.']];
  const views = [['inside.webp', 'Inside the academic block'], ['roads.webp', 'The roads of JUIT'], ['night.webp', 'The campus at dusk']];
  return <main className="home">
    <section className="hero"><p className="intro">From the hills of Waknaghat to every corner of the world, discover the people, paths and connections that bring JUIT together.</p><div className="stage"><h1 className="headline">The journey<br/><em>never graduates.</em></h1><img className="scene" src="/images/campus-cut.webp" alt="Watercolour view of the JUIT campus and the hills around it" width="2200" height="1238" /><div className="headline outline" aria-hidden="true">The journey<br/><em>never graduates.</em></div></div><div className="actions"><Link className="button primary" to="/alumni">Explore alumni</Link><Link className="button" to="/register">Join the archive</Link></div></section>
    <section className="band split">
      <div><p className="label">The community</p><h2>One campus. A thousand different directions.</h2><p>Every journey begins somewhere. For the JUIT community, it begins in the hills of Waknaghat. Today, those connections extend across industries, cities and countries.</p>
        <div className="cta-row">{[['/alumni', 'Explore alumni', 'primary'], ['/batches', 'Browse batches', ''], ['/departments', 'Discover departments', '']].map(([to, t, kind]) => <Link key={to} className={`button cta-arrow ${kind}`} to={to}>{t}<span aria-hidden="true">→</span></Link>)}</div></div>
      <div className="photos">{img('roads.webp', 'Watercolour of the road winding through campus')}{img('inside.webp', 'Watercolour of the atrium inside the academic block')}</div>
    </section>
    <section className={"band tint network"}>
      <div><p className="label">The network</p><h2>Find your place in the JUIT community.</h2><p>Explore the people, batches and academic communities connected to JUIT.</p>
        <ol className="ways">{ways.map(([to, t, d], i) => <li key={t}><Link to={to}><span className="num" aria-hidden="true">0{i + 1}</span><span><h3>{t}</h3><p>{d}</p></span><span className="arrow" aria-hidden="true">→</span></Link></li>)}</ol></div>
      <div className="glance"><p className="label">The network at a glance</p><dl className="counts">{counts.map(([k, t]) => <div key={k}><dt>{t}</dt><dd>{Number.isFinite(stats?.[k]) ? <CountUp value={stats[k]} suffix={k === 'batches' ? '' : '+'} /> : <span className="pending">{stats === null ? 'Loading…' : 'Unavailable'}</span>}</dd></div>)}</dl>{img('night.webp', '', { className: 'skyline' })}</div>
    </section>
    <section className="band" id="map" ref={mapBox}><p className="label">Where they are</p><h2>From Waknaghat to the world.</h2><p>A community that began in the hills of Himachal Pradesh and now reaches across the globe.</p>
      {near ? <Boundary><React.Suspense fallback={<div className="preview-map" />}><MapPreview /></React.Suspense></Boundary> : <div className="preview-map" />}
      <p><Link className="button primary" to="/map">Explore the full alumni map</Link></p></section>
    <section className="band tint" id="campus"><p className="label">The campus</p><h2>The place where it all began.</h2><p>Set in the hills of Waknaghat, JUIT is more than a campus. It is where friendships, ambitions and lifelong connections take shape.</p>
      <div className="gallery3">{views.map((v) => <figure key={v[0]}><button onClick={() => setZoom(v)} aria-label={`Enlarge: ${v[1]}`}>{img(v[0], v[1])}</button><figcaption>{v[1]}</figcaption></figure>)}</div>
      <dialog ref={dialog} onClose={() => setZoom(null)}>{zoom && img(zoom[0], zoom[1])}<form method="dialog"><button className="button">Close</button></form></dialog></section>
    <section className="band navy reconnect">
      <div><p className="label">Reconnect with JUIT</p><h2>Your JUIT story continues beyond graduation.</h2><p>Reconnect with your university, find your batchmates and remain part of a community that continues to grow.</p>
        <Cta primary to="/register">Register as an alumnus</Cta>
        <div className="actions"><Cta to="/profile-update">Update your profile</Cta><Cta to="/profile-update#journey">Share your journey</Cta></div></div>
      {img('night.webp', 'Watercolour aerial view of the campus at dusk', { className: 'tower' })}
    </section>
  </main>;
}

export function Footer() {
  const links = (label, list, className) => <nav aria-label={label} className={className}>{list.map(([to, t]) => <Link key={to} to={to}>{t}</Link>)}</nav>;
  return <footer className="site-foot">
    <div className="foot-main"><div><div className="foot-brand"><img src="/logos/juit.png" alt="Jaypee University of Information Technology" width="52" height="51" /><b>JUIT Beyond</b></div><p>The alumni network of Jaypee University of Information Technology, Waknaghat.</p><p>Connecting generations of JUIT.</p></div>
      {links('Explore', [['/alumni', 'Explore alumni'], ['/stories', 'Stories'], ['/achievements', 'Achievements'], ['/events', 'Events'], ['/batches', 'Batches'], ['/map', 'Where they are'], ['/register', 'Register']], 'foot-explore')}</div>
    {links('Information', [['/about', 'About JUIT Beyond'], ['/contact', 'Contact'], ['/privacy', 'Privacy'], ['/terms', 'Terms and Conditions']], 'foot-info')}
    <div className="foot-legal"><span>© {new Date().getFullYear()} JUIT Beyond. All rights reserved.</span><span>Waknaghat, Himachal Pradesh, India</span></div>
  </footer>;
}

export function Departments() {
  const [list, setList] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => { get('/api/v1/public/departments').then((r) => setList(r.data)).catch(() => setFailed(true)); }, []);
  return <main className="section"><h1 className="page-title">Departments</h1>{failed ? <p>Departments could not be loaded. Please try again.</p> : !list ? <Skeleton label="Loading departments" /> : !list.length ? <Empty title="No departments have been added yet."><Link className="button" to="/alumni">Explore alumni</Link></Empty> : <ul className="index">{list.map((d) => <li key={d.id}><Link to={`/alumni?department=${d.id}`}><h3>{d.name}</h3></Link></li>)}</ul>}</main>;
}

export const info = {
  about: ['About JUIT Beyond', 'JUIT Beyond is the alumni platform of Jaypee University of Information Technology, Waknaghat. It helps graduates find one another and share where their journeys have led.'],
  contact: ['Contact', 'For questions about your profile or this site, write to the alumni team.'],
  privacy: ['Privacy', 'A profile is published only with your consent and after admin review. It can show your name, batch, department, designation, organisation, city, country, higher studies, LinkedIn link and approved details. Your email address and phone number are not shown publicly; authorised administrators can see them. You can ask for your profile to be removed at any time.'],
  terms: ['Terms and conditions', 'Submit only accurate information about yourself. Administrators may review, edit, decline or remove submissions. Do not use the directory for bulk collection, advertising or harassment.'],
};
export function Info({ page }) {
  const [email, setEmail] = useState(null);
  useEffect(() => { if (page === 'contact') get('/api/v1/public/site').then((s) => setEmail(s.supportEmail || '')).catch(() => setEmail('')); }, [page]);
  return <main className="section"><h1 className="page-title">{info[page][0]}</h1>{page !== 'contact' ? <p>{info[page][1]}</p> : email === null ? <Skeleton rows={2} label="Loading contact details" /> : <><p>{info[page][1]}</p><dl className="contact-grid">{[['Email', email && <a href={`mailto:${email}`}>{email}</a>], ['Phone'], ['Office']].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span>Details will be published here.</span>}</dd></div>)}</dl></>}{page === 'privacy' && <p><Link to="/withdraw-consent">Remove my profile</Link></p>}</main>;
}
