import { useState, useCallback } from 'react';

function makeUuidV4() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function useIdempotencyKey() {
  const [key, setKey] = useState(() => makeUuidV4());
  const rotateKey = useCallback(() => {
    const next = makeUuidV4();
    setKey(next);
    return next;
  }, []);
  return { idempotencyKey: key, rotateKey };
}
