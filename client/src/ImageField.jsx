import React, { useEffect, useState } from 'react';
import { checkImage } from './lib/images.js';

// Cover image inside the editor. The file is sent after the item is saved, because a new item needs an id.
export function ImageField({ editing, poster, onPoster }) {
  const [preview, setPreview] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    if (!poster.file) return setPreview('');
    const url = URL.createObjectURL(poster.file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [poster.file]);
  const current = editing?.image_url && !poster.remove ? `/api/v1/admin/posts/${editing.id}/poster?v=${encodeURIComponent(editing.image_url)}` : '';
  const shown = preview || current;
  const pick = (e) => {
    const file = e.target.files[0]; if (!file) return;
    const bad = checkImage(file); setError(bad || '');
    if (bad) e.target.value = ''; else onPoster({ file, remove: false });
  };
  return <fieldset className="imagefield"><legend>Cover image</legend>
    <div className="preview">{shown ? <img src={shown} alt="Selected cover" /> : <span>No image</span>}</div>
    <div><label>{shown ? 'Replace image' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} /></label>
      <small>JPG, PNG or WebP, up to 4 MB. It is saved when you save the item.</small>
      {error && <p role="alert">{error}</p>}
      {shown && <button type="button" className="button" onClick={(e) => { e.currentTarget.closest('fieldset').querySelector('input').value = ''; onPoster({ file: null, remove: Boolean(editing?.image_url) }); }}>Remove image</button>}
      {poster.remove && <p role="status">The image will be removed when you save.</p>}</div>
  </fieldset>;
}
