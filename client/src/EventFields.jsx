// The event-only part of the content editor, including the poster with a preview before saving.
import React, { useEffect, useState } from 'react';

export const MAX_POSTER = 4 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function EventFields({ editing, poster, onPoster }) {
  const [preview, setPreview] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    if (!poster.file) { setPreview(''); return; }
    const url = URL.createObjectURL(poster.file);
    setPreview(url); return () => URL.revokeObjectURL(url);
  }, [poster.file]);
  const choose = (e) => {
    const file = e.target.files[0];
    const bad = file && (!TYPES.includes(file.type) ? 'Use a JPG, PNG or WebP image.' : file.size > MAX_POSTER ? 'The poster must be 4 MB or smaller.' : '');
    setError(bad || '');
    if (bad) e.target.value = '';
    onPoster({ file: bad ? null : file ?? null, remove: false });
  };
  const src = preview || (!poster.remove && editing?.image_url ? `/api/v1/admin/posts/${editing.id}/poster?v=${encodeURIComponent(editing.image_url)}` : '');
  return <><fieldset className="formgrid"><legend>Schedule and location</legend>
    <label>Event date<input name="eventDate" type="date" required defaultValue={editing?.event_date || ''} /></label>
    <label>Time<input name="eventTime" type="time" defaultValue={editing?.event_time || ''} /></label>
    <label>Venue or location<input name="location" maxLength={200} defaultValue={editing?.location || ''} /></label>
    <label>Category (optional)<input name="category" maxLength={60} placeholder="Reunion, Talk, Meet-up" defaultValue={editing?.category || ''} /></label>
  </fieldset><fieldset className="formgrid"><legend>Registration</legend>
    <label>Google Form Registration Link<input name="googleFormUrl" type="url" maxLength={500} placeholder="https://forms.gle/…" defaultValue={editing?.google_form_url || ''} />
      <small>Leave empty to remove the registration button.</small></label>
  </fieldset><fieldset className="formgrid"><legend>Poster</legend>
    <label>Event poster (JPG, PNG or WebP, up to 4 MB)<input key={poster.remove ? 'removed' : 'file'} type="file" accept={TYPES.join(',')} onChange={choose} /></label>
    {error && <p role="alert" className="error">{error}</p>}
    {src && <><img className="poster-preview" src={src} alt="Poster preview" />
      <button type="button" className="danger small" onClick={() => onPoster({ file: null, remove: true })}>Remove poster</button></>}
    {poster.remove && <p role="status">The poster will be removed when you save.</p>}
  </fieldset></>;
}
