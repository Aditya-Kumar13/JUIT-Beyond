import React, { useState } from 'react';

export function CopyButton({ value, label }) {
  const [done, setDone] = useState('');
  const copy = () => Promise.resolve(navigator.clipboard?.writeText(value) ?? Promise.reject()).then(() => setDone('Copied'), () => setDone('Copy failed')).finally(() => setTimeout(() => setDone(''), 2000));
  return <button type="button" className="ghost small" onClick={copy} aria-label={`Copy ${label}`}><span aria-live="polite">{done || 'Copy'}</span></button>;
}

export function ContactValue({ kind, value, name }) {
  if (!value) return <span className="muted">{kind === 'email' ? 'Email' : 'Phone'} not available for this alumnus</span>;
  return <span className="contact-value"><a href={`${kind === 'email' ? 'mailto' : 'tel'}:${value}`}>{value}</a><CopyButton value={value} label={`${kind} of ${name}`} /></span>;
}

// Holds its own state, so one record can never show or overwrite another's value or error.
export function ContactReveal({ id, name, kind = 'email' }) {
  const [state, setState] = useState({ step: 'hidden' });
  const show = async () => {
    setState({ step: 'loading' });
    try {
      const res = await fetch(`/api/v1/admin/alumni/${id}/contact?field=${kind}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || 'Could not load. Please try again.');
      setState({ step: 'shown', value: json[kind] });
    } catch (e) { setState({ step: 'failed', message: e instanceof TypeError ? 'Could not reach the server. Please try again.' : e.message }); }
  };
  const shown = state.step === 'shown';
  return <div className="reveal">
    <button type="button" className="small" disabled={state.step === 'loading'} aria-expanded={shown} aria-label={`${shown ? 'Hide' : 'Show'} ${kind} for ${name}`} onClick={shown ? () => setState({ step: 'hidden' }) : show}>{shown ? 'Hide' : 'Show'} {kind}</button>
    {state.step === 'loading' && <span role="status">Loading…</span>}
    {shown && <ContactValue kind={kind} value={state.value} name={name} />}
    {state.step === 'failed' && <span role="alert" className="error">{state.message}</span>}
  </div>;
}
