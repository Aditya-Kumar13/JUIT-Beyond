import React, { useEffect, useState } from 'react';
const group = (c) => /contacts?\./.test(c) ? 'Private information' : /import|alumni\.export/.test(c) ? 'Import and export' : c.startsWith('alumni.') ? 'Alumni management' : /stories|events|submissions/.test(c) ? 'Content and submissions' : 'Administration';
export function RoleEditor({ role, permissions, onSave, onRename }) {
  const saved = [...role.codes].sort().join();
  const [codes, setCodes] = useState(role.codes);
  useEffect(() => setCodes(role.codes), [saved]);
  const dirty = [...codes].sort().join() !== saved;
  useEffect(() => { if (!dirty) return; const warn = (e) => e.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const groups = Object.groupBy ? Object.groupBy(permissions, (p) => group(p.code)) : permissions.reduce((g, p) => ({ ...g, [group(p.code)]: [...(g[group(p.code)] || []), p] }), {});
  return <details className="panel role"><summary><strong>{role.name}</strong> <span>{codes.length} {codes.length === 1 ? 'permission' : 'permissions'} · Edit</span>{dirty && <span className="tag">Unsaved changes</span>}</summary>
    <div className="rolegrid">{Object.entries(groups).map(([title, list]) => <fieldset key={title}><legend>{title}</legend>{list.map((p) => <label key={p.code}><input type="checkbox" checked={codes.includes(p.code)} onChange={(e) => setCodes(e.target.checked ? [...codes, p.code] : codes.filter((c) => c !== p.code))} /> {p.description}</label>)}</fieldset>)}</div>
    <div className="actions"><button type="button" className="button primary" disabled={!dirty} onClick={() => onSave(codes)}>Save changes</button><button type="button" className="button" disabled={!dirty} onClick={() => setCodes(role.codes)}>Cancel</button>{role.name !== 'admin' && <button type="button" className="button" onClick={onRename}>Rename</button>}</div></details>;
}
