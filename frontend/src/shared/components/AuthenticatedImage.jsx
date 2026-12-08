import React, { useEffect, useState } from 'react';
import { apiClient } from '../../lib/apiClient.js';

export function AuthenticatedImage({ url, alt, className = '' }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url) return undefined;
    let revoked = false;
    let objUrl = null;

    apiClient.raw
      .get(url, { responseType: 'blob' })
      .then((res) => {
        if (revoked) return;
        objUrl = URL.createObjectURL(res.data);
        setSrc(objUrl);
      })
      .catch(() => {
        if (!revoked) setError(true);
      });

    return () => {
      revoked = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [url]);

  if (error) {
    return <div className="p-4 text-xs text-coral-700 bg-coral-50 rounded-control">Unable to load document image.</div>;
  }
  if (!src) {
    return <div className="p-4 text-xs font-mono text-slate-400">Loading document…</div>;
  }
  return <img src={src} alt={alt} className={className} />;
}
