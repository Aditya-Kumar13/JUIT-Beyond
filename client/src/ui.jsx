// Small shared pieces: loading, empty, status, breadcrumbs, access denied and confirmation.
import React from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icons.jsx';

export function Skeleton({ rows = 3, label = 'Loading' }) {
  return <div className="skeleton" role="status"><span className="sr-only">{label}…</span>{Array.from({ length: rows }, (_, i) => <i key={i} aria-hidden="true" />)}</div>;
}
export function Empty({ title, text, children }) {
  return <div className="empty"><h2>{title}</h2>{text && <p>{text}</p>}{children && <div className="actions">{children}</div>}</div>;
}
const badges = { published: 'Published', unpublished: 'Unpublished', draft: 'Unpublished', archived: 'Archived', unverified: 'Unverified', verified: 'Email verified' };
export function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{badges[status] ?? status}</span>;
}
export function Crumbs({ items }) {
  return <nav className="crumbs" aria-label="Breadcrumb"><ol>{items.map(([label, to], i) => <li key={label}>{to ? <Link to={to}>{label}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{label}</span>}</li>)}</ol></nav>;
}
export function Forbidden() {
  return <main className="section login forbidden"><span className="forbidden-mark"><Icon name="lock" size={28} /></span><p className="forbidden-code">403</p><h1 className="page-title">Access denied</h1><p>Your role does not include this page. A Super Admin can change what your role can do.</p><Link className="button primary" to="/admin/login">Back to dashboard</Link></main>;
}

// Replaces window.confirm and window.prompt. Resolves to false when cancelled; otherwise true, or the typed text.
export function confirmAction({ title, text = '', confirmLabel = 'Confirm', danger = false, input }) {
  return new Promise((resolve) => {
    const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
    const dialog = el('dialog', { className: 'confirm' }), form = el('form', { method: 'dialog' }), actions = el('div', { className: 'confirm-actions' });
    dialog.setAttribute('aria-label', title);
    form.append(el('h2', { textContent: title }));
    if (text) form.append(el('p', { textContent: text }));
    let field;
    if (input) {
      field = el('input', { value: input.value ?? '', required: true, minLength: input.minLength ?? 1, maxLength: input.maxLength ?? 500 });
      const label = el('label', { textContent: input.label }); label.append(field); form.append(label);
    }
    const cancel = el('button', { type: 'button', className: 'button', textContent: 'Cancel' });
    const ok = el('button', { type: 'submit', className: `button ${danger ? 'danger' : 'primary'}`, textContent: confirmLabel });
    actions.append(cancel, ok); form.append(actions); dialog.append(form);
    let result = false;
    cancel.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (field && field.value.trim().length < (input.minLength ?? 1)) { field.setCustomValidity(`Enter at least ${input.minLength ?? 1} characters.`); field.reportValidity(); return; }
      result = field ? field.value.trim() : true; dialog.close();
    });
    field?.addEventListener('input', () => field.setCustomValidity(''));
    const leave = () => dialog.close();
    window.addEventListener('popstate', leave);
    dialog.addEventListener('close', () => { window.removeEventListener('popstate', leave); dialog.remove(); resolve(result); });
    // Inside #root so the shared button styles apply.
    (document.getElementById('root') ?? document.body).append(dialog);
    dialog.showModal();
    (field ?? (danger ? cancel : ok)).focus();
  });
}

export function AnnouncementBar({ text, email }) {
  if (!text) return null;
  return <aside className="announce" role="status"><p>{text}{email && <> <a href={`mailto:${email}`}>Contact us</a></>}</p></aside>;
}

export function Button({ primary, className = '', ...props }) {
  return <button className={`button ${primary ? 'primary' : ''} ${className}`.trim()} {...props} />;
}
export function Field({ label, as: Tag = 'input', ...props }) {
  return <label>{label}<Tag {...props} /></label>;
}

export const degrees = ['BTech', 'MTech', 'PhD', 'Not Applicable', 'Needs Review'];
// Only a confirmed JUIT degree gets a badge.
export function DegreeBadge({ value }) {
  return degrees.slice(0, 3).includes(value) ? <span className="degree">{value} | JUIT</span> : null;
}
export function DegreeSelect({ value }) {
  return <label>JUIT Degree Level<select name="juit_degree_level" defaultValue={value || 'Needs Review'}>{degrees.map((d) => <option key={d}>{d}</option>)}</select></label>;
}
