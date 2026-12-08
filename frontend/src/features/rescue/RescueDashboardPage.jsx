import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import RescueLayout from '../../layouts/RescueLayout.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useIncidentList } from '../incidents/hooks.js';
import { incidentsApi } from '../incidents/api.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { STATUS_LABELS } from '../../shared/constants/incident.js';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export function RescueDashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showAllSeverities, setShowAllSeverities] = useState(false);
  const [claimBanner, setClaimBanner] = useState('');

  const isApproved = user?.verification?.status === 'approved';
  const assignedQuery = useIncidentList('assigned', {}, { enabled: isApproved });
  const claimableQuery = useIncidentList('claimable', {}, { enabled: isApproved });
  const handoverQuery = useIncidentList('handover', {}, { enabled: isApproved });

  const claimMut = useMutation({
    mutationFn: ({ id, revision }) => incidentsApi.claim(id, { expectedRevision: revision }),
    onSuccess: () => {
      setClaimBanner('');
      queryClient.invalidateQueries({ queryKey: ['incidents', 'list'] });
    },
    onError: (err) => {
      setClaimBanner(err?.message || 'Unable to claim incident');
      queryClient.invalidateQueries({ queryKey: ['incidents', 'list'] });
    },
  });

  const assigned = assignedQuery.data?.pages?.flatMap((p) => p.data || []) || [];
  const rawClaimable = claimableQuery.data?.pages?.flatMap((p) => p.data || []) || [];
  const claimable = showAllSeverities
    ? rawClaimable
    : rawClaimable.filter((i) => ['high', 'critical'].includes(i.severity) || i.type === 'sos');
  const handover = handoverQuery.data?.pages?.flatMap((p) => p.data || []) || [];

  return (
    <RescueLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">Rescue Team Operations</h1>
          <p className="text-xs text-slate-500">Manage active dispatches and claim available emergencies.</p>
        </div>

        {!isApproved && (
          <div role="status" className="p-4 rounded-panel border border-amber-300 bg-amber-50 text-amber-950 text-xs">
            Your organisation verification status is <strong>{user?.verification?.status}</strong>. Operational queues unlock once EOC approves your registration.
          </div>
        )}

        {claimBanner && (
          <div role="alert" className="p-3 rounded-control border border-coral-300 bg-coral-50 text-coral-900 text-xs">
            {claimBanner}
          </div>
        )}

        {isApproved && (
          <>
            <section className="space-y-3">
              <h2 className="text-sm font-mono font-bold uppercase text-slate-700">My Active Assignments ({assigned.length})</h2>
              <QueryState
                query={assignedQuery}
                isEmpty={assigned.length === 0}
                empty={<div className="p-6 text-xs text-slate-500 border rounded-panel">No active incidents assigned to your team.</div>}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {assigned.map((inc) => (
                    <Link
                      key={inc.id}
                      to={`/rescue/incidents/${inc.id}`}
                      className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel hover:border-blue-600 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{inc.title}</span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-800">
                          {STATUS_LABELS[inc.status] || inc.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 font-mono">{inc.severity.toUpperCase()} · {inc.category}</div>
                    </Link>
                  ))}
                </div>
              </QueryState>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-mono font-bold uppercase text-slate-700">Available to Claim ({claimable.length})</h2>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={showAllSeverities}
                    onChange={(e) => setShowAllSeverities(e.target.checked)}
                  />
                  Show all severities
                </label>
              </div>
              <QueryState
                query={claimableQuery}
                isEmpty={claimable.length === 0}
                empty={<div className="p-6 text-xs text-slate-500 border rounded-panel">No unassigned claimable incidents right now.</div>}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {claimable.map((inc) => (
                    <div key={inc.id} className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">
                          {inc.type === 'sos' && <span className="text-coral-700 mr-1">[SOS]</span>}
                          {inc.title}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-coral-50 text-coral-800">
                          {inc.severity}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{inc.description}</p>
                      <div className="flex items-center justify-between pt-1">
                        <Link to={`/rescue/incidents/${inc.id}`} className="text-xs text-blue-700 font-semibold hover:underline">
                          View Details
                        </Link>
                        <button
                          type="button"
                          disabled={claimMut.isPending}
                          onClick={() => claimMut.mutate({ id: inc.id, revision: inc.revision })}
                          className="px-3 py-1 rounded-control bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                        >
                          Claim Dispatch
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </QueryState>
            </section>

            {handover.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-mono font-bold uppercase text-slate-500">Recently Handed Over (Read-Only)</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {handover.map((inc) => (
                    <Link key={inc.id} to={`/rescue/incidents/${inc.id}`} className="p-3 rounded-panel border border-line bg-slate-50 text-xs">
                      <span className="font-semibold">{inc.title}</span> — {STATUS_LABELS[inc.status] || inc.status}
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </RescueLayout>
  );
}

export default RescueDashboardPage;
