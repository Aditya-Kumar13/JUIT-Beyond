import React, { useState } from 'react';

export default function Password(props) {
  const [shown, setShown] = useState(false);
  const label = shown ? 'Hide password' : 'Show password';
  return <span className="pw"><input {...props} type={shown ? 'text' : 'password'} /><button type="button" className="linklike eye" aria-label={label} title={label} onClick={() => setShown(!shown)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />{shown && <path d="M3 3l18 18" />}</svg></button></span>;
}
