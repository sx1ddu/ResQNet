import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import { verificationApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { QueryState } from '../../shared/components/QueryState.jsx';

export function DirectoryPage() {
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('approved');

  const query = useQuery({
    queryKey: qk.verification.list({ status, role: role || undefined }),
    queryFn: () => verificationApi.list({ status, ...(role ? { role } : {}) }),
  });

  const orgs = query.data || [];

  return (
    <EOCLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold text-ink-950 dark:text-white">Emergency Organisation Directory</h1>
          <div className="flex gap-2">
            <select aria-label="Filter by organisation role" value={role} onChange={(e) => setRole(e.target.value)} className="rounded-control border border-line px-2.5 py-1.5 text-xs bg-white">
              <option value="">All Organisation Roles</option>
              <option value="rescue_team">Rescue Teams</option>
              <option value="hospital">Hospitals</option>
              <option value="shelter">Shelters</option>
            </select>
            <select aria-label="Filter by verification status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-control border border-line px-2.5 py-1.5 text-xs bg-white">
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        <QueryState
          query={query}
          isEmpty={orgs.length === 0}
          empty={<div className="p-8 text-center text-xs text-slate-500 border rounded-panel">No organisations match these filters.</div>}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {orgs.map((org) => (
              <div key={org.id} className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{org.organizationName || org.name}</span>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100">{org.role}</span>
                </div>
                <div className="text-xs text-slate-600">{org.email}</div>
                {org.phone && <div className="text-xs font-mono text-slate-500">{org.phone}</div>}
              </div>
            ))}
          </div>
        </QueryState>
      </div>
    </EOCLayout>
  );
}

export default DirectoryPage;
