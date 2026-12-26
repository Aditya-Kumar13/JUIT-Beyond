import React, { useEffect, useRef, useState } from 'react';

// Counts up once, the first time it is seen. Screen readers only get the final value.
export default function CountUp({ value, suffix = '', duration = 1700 }) {
  const box = useRef(null), done = useRef(false), [seen, setSeen] = useState(false), [shown, setShown] = useState(0);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); watch.disconnect(); } }, { threshold: 0.6 });
    watch.observe(box.current); return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!seen) return;
    if (done.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done.current = true; setShown(value); return; }
    let frame, start;
    const step = (now) => {
      start ??= now;
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step); else done.current = true;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [seen, value, duration]);
  const format = (n) => `${n.toLocaleString('en-IN')}${n > 0 ? suffix : ''}`;
  // The hidden final value reserves the width, so nothing shifts while counting.
  return <span className="countup" ref={box}><span className="final">{format(value)}</span><span aria-hidden="true">{format(shown)}</span></span>;
}
