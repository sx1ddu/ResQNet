import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import CitizenLayout from '../../layouts/CitizenLayout.jsx';
import { facilitiesApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { QueryState } from '../../shared/components/QueryState.jsx';

export function CitizenFacilitiesPage() {
  const [type, setType] = useState('');
  const query = useQuery({
    queryKey: qk.facilities.public({ type: type || undefined }),
    queryFn: () => facilitiesApi.listPublic(type ? { type } : {}),
  });

  const facilities = query.data || [];

  return (
    <CitizenLayout>
      <div className="max-w-4xl mx-auto space-y-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">Hospitals & Relief Shelters</h1>
            <p className="text-xs text-slate-500">Live operational status and occupancy indicators.</p>
          </div>
          <select
            aria-label="Filter facilities by type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="rounded-control border border-line bg-white px-3 py-1.5 text-xs"
          >
            <option value="">All Facilities</option>
            <option value="shelter">Shelters</option>
            <option value="hospital">Hospitals</option>
          </select>
        </div>

        <QueryState
          query={query}
          isEmpty={facilities.length === 0}
          empty={<div className="p-8 text-center text-xs text-slate-500 border rounded-panel">No facilities found.</div>}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {facilities.map((f) => (
              <div key={f.id} className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{f.name}</span>
                  <span
                    className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-bold ${
                      f.status === 'operational'
                        ? 'bg-teal-50 text-teal-800'
                        : f.status === 'full'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-coral-50 text-coral-800'
                    }`}
                  >
                    {f.status}
                  </span>
                </div>
                <div className="text-xs text-slate-600">{f.location?.address}</div>
                <div className="text-xs font-mono text-slate-500">
                  {f.type.toUpperCase()} · Occupancy: {f.occupancyPercent}%
                </div>
              </div>
            ))}
          </div>
        </QueryState>
      </div>
    </CitizenLayout>
  );
}

export default CitizenFacilitiesPage;
