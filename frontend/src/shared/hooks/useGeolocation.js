import { useState, useCallback } from 'react';

export function useGeolocation() {
  const [coords, setCoords] = useState(null);
  const [accuracyMeters, setAccuracyMeters] = useState(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);

  const requestFix = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setError('Geolocation is not supported in this browser. Pick a location on the map or enter an address.');
      return;
    }
    setStatus('locating');
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lng: pos.coords.longitude, lat: pos.coords.latitude });
        setAccuracyMeters(Math.round(pos.coords.accuracy || 0));
        setStatus('ready');
      },
      (err) => {
        setStatus('error');
        setError(err?.message || 'Unable to read GPS coordinates. Place the pin manually on the map.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, []);

  return { coords, accuracyMeters, status, error, requestFix };
}
