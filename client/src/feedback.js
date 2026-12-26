// One feedback system for every save: busy button, message beside it, and a toast. Only server responses trigger success.
let last = null;
for (const type of ['click', 'submit', 'change']) document.addEventListener(type, (e) => {
  const el = type === 'submit' ? e.submitter : e.target.closest?.('button, a.button, select, input[type=file]');
  if (el && !el.closest('.fb')) last = el;
}, true);
const done = [[/roles?\b|\/super\/users\/[^/]+$/, 'Role updated successfully'], [/publish/, 'Publication status updated'], [/reject/, 'Submission rejected'], [/approve/, 'Submission approved'], [/import/, 'Import step completed'], [/\/posts/, 'Content saved'], [/password|forgot/, 'Request completed'], [/submissions|profile-updates/, 'Sent for review'], [/signup/, 'You are signed up']];
function show(kind, text, anchor) {
  const host = anchor?.closest('dialog[open]') || document.body, nodes = [];
  const make = (cls) => { const n = document.createElement('div'); n.className = `fb ${cls} fb-${kind}`; const t = document.createElement('span'); t.textContent = `${kind === 'success' ? '✓' : '!'} ${text}`; n.append(t); host.append(n); nodes.push(n); return n; };
  let stack = host.querySelector(':scope > .fb-stack');
  if (!stack) { stack = document.createElement('div'); stack.className = 'fb-stack'; host.append(stack); }
  const toast = make('fb-toast'); toast.setAttribute('role', kind === 'error' ? 'alert' : 'status'); stack.append(toast);
  const close = document.createElement('button'); close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Dismiss'); toast.append(close);
  const remove = () => { nodes.forEach((n) => n.remove()); document.removeEventListener('keydown', esc); };
  const esc = (e) => e.key === 'Escape' && remove();
  close.onclick = remove; document.addEventListener('keydown', esc);
  const r = anchor?.isConnected && anchor.getBoundingClientRect();
  if (r && r.width) { const note = make('fb-note'); note.setAttribute('aria-hidden', 'true'); note.style.top = `${r.bottom + scrollY + 6}px`; note.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 270))}px`; if (host !== document.body) { note.style.position = 'fixed'; note.style.top = `${r.bottom + 6}px`; } }
  if (kind === 'success') setTimeout(remove, 5000);
}
const original = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const url = String(input.url || input), method = (options.method || input.method || 'GET').toUpperCase();
  if (method === 'GET' || !url.includes('/api/') || /logout/.test(url)) return original(input, options);
  const el = last, button = el?.matches('button') ? el : null, was = button?.disabled;
  if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  const restore = () => { if (button) { button.disabled = was; button.removeAttribute('aria-busy'); } };
  try {
    const res = await original(input, options);
    const body = await res.clone().json().catch(() => ({}));
    restore();
    if (!res.ok) show('error', res.status >= 500 ? 'Something went wrong on the server. Please try again.' : body.message || 'That did not work.', el);
    else if (!url.includes('/login')) {
      const counts = ['created', 'updated', 'skipped', 'failed'].filter((k) => typeof body[k] === 'number').map((k) => `${body[k]} ${k}`).join(', ');
      show(body.failed ? 'warning' : 'success', counts || body.message || done.find(([p]) => p.test(url.split('?')[0]))?.[1] || (method === 'DELETE' ? 'Deleted' : 'Saved successfully'), el);
    }
    return res;
  } catch (error) { restore(); show('error', 'Could not reach the server. Check your connection and try again.', el); throw error; }
};
