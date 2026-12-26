// Runs after the event itself is saved (a new event needs an id first).
export async function savePoster(id, { file, remove }) {
  if (!file && !remove) return;
  const res = await fetch(`/api/v1/admin/photo/post/${id}${file ? '' : '/remove'}`, { method: 'POST', headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' }, body: file || '{}' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'The poster could not be saved.');
}
