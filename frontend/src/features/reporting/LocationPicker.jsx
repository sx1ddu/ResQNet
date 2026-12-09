import React, { useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
// Bundled with the map chunk instead of loading from a third-party CDN (works offline / behind strict networks).
import 'leaflet/dist/leaflet.css';
import { useGeolocation } from '../../shared/hooks/useGeolocation.js';

const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';
const TILE_URL = import.meta.env.VITE_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_CENTER = [19.043, 72.861];

const pinIcon = L.divIcon({
  className: 'resqnet-picker-pin',
  html: '<div style="width:18px;height:18px;border-radius:9999px;background:#1d4ed8;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function ClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lng: Number(e.latlng.lng.toFixed(6)), lat: Number(e.latlng.lat.toFixed(6)), source: 'pin' });
    },
  });
  return null;
}

export function LocationPicker({ value, onChange, onReporterFix }) {
  const geo = useGeolocation();
  const [manualAddress, setManualAddress] = useState(value?.address || '');

  const center = useMemo(() => {
    if (value?.lat != null && value?.lng != null) return [value.lat, value.lng];
    return DEFAULT_CENTER;
  }, [value]);

  const handleUseGps = () => {
    geo.requestFix();
  };

  React.useEffect(() => {
    if (geo.coords) {
      const fix = {
        lng: geo.coords.lng,
        lat: geo.coords.lat,
        accuracyMeters: geo.accuracyMeters,
      };
      onReporterFix?.(fix);
      onChange({
        lng: geo.coords.lng,
        lat: geo.coords.lat,
        address: manualAddress,
        source: 'gps',
        accuracyMeters: geo.accuracyMeters ?? undefined,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.coords]);

  const handlePickOnMap = (picked) => {
    onChange({
      lng: picked.lng,
      lat: picked.lat,
      address: manualAddress,
      source: 'pin',
    });
  };

  const handleUseDemoSample = () => {
    onChange({
      lng: 72.8339,
      lat: 19.0016,
      address: manualAddress || 'Hindmata Junction, Mumbai (Demo)',
      source: 'demo',
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleUseGps}
          className="px-3 py-1.5 rounded-control bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
        >
          {geo.status === 'locating' ? 'Getting GPS…' : 'Use My GPS Location'}
        </button>
        {IS_DEMO_MODE && (
          <button
            type="button"
            onClick={handleUseDemoSample}
            className="px-3 py-1.5 rounded-control border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold"
          >
            Use Demo Location
          </button>
        )}
        {value?.lat != null && (
          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
            Selected: {value.lat.toFixed(4)}, {value.lng.toFixed(4)} ({value.source})
            {value.accuracyMeters ? ` ±${value.accuracyMeters}m` : ''}
          </span>
        )}
      </div>

      {geo.error && (
        <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-control p-2">
          {geo.error}
        </p>
      )}

      <div>
        <label htmlFor="incident-address" className="block text-xs font-semibold mb-1">
          Landmark / Street Address (optional)
        </label>
        <input
          id="incident-address"
          type="text"
          value={manualAddress}
          maxLength={300}
          onChange={(e) => {
            const addr = e.target.value;
            setManualAddress(addr);
            if (value?.lng != null && value?.lat != null) {
              onChange({ ...value, address: addr });
            }
          }}
          placeholder="e.g. Near Hindmata Flyover, Dadar East"
          className="w-full rounded-control border border-line dark:border-surfaceDark-border bg-white dark:bg-ink-950 px-3 py-2 text-xs"
        />
      </div>

      <div className="h-56 w-full rounded-panel overflow-hidden border border-line dark:border-surfaceDark-border">
        <MapContainer center={center} zoom={13} className="h-full w-full">
          <TileLayer url={TILE_URL} attribution="&copy; OpenStreetMap contributors" />
          <ClickHandler onPick={handlePickOnMap} />
          {value?.lat != null && value?.lng != null && (
            <Marker
              position={[value.lat, value.lng]}
              icon={pinIcon}
              draggable
              eventHandlers={{
                dragend(e) {
                  const pos = e.target.getLatLng();
                  handlePickOnMap({
                    lng: Number(pos.lng.toFixed(6)),
                    lat: Number(pos.lat.toFixed(6)),
                  });
                },
              }}
            />
          )}
        </MapContainer>
      </div>
      <p className="text-[11px] text-slate-500">
        Click anywhere on the map or drag the pin to mark the exact emergency location (even if you are reporting from somewhere else).
      </p>
    </div>
  );
}
