// An image from Firebase Storage, read with getBlob so storage.rules check every read.
import React, { useEffect, useState } from 'react';
import { storedImageUrl } from '../firebase/storageService';

export default function StoredImage({ path, alt, className, missing = 'No image.' }) {
  const [state, setState] = useState({ url: null, failed: false });
  useEffect(() => {
    setState({ url: null, failed: false });
    if (!path) return undefined;
    let active = true;
    let made = null;
    storedImageUrl(path)
      .then((url) => {
        made = url;
        if (active) setState({ url, failed: false });
        else URL.revokeObjectURL(url);
      })
      .catch(() => active && setState({ url: null, failed: true }));
    return () => {
      active = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  if (!path) return <span className="hint">{missing}</span>;
  if (state.failed) return <span className="hint">The image could not be loaded.</span>;
  if (!state.url) return <span className="hint" role="status">Loading image…</span>;
  return <img src={state.url} alt={alt} className={className} />;
}
