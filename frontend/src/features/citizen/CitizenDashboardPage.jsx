import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import CitizenLayout from '../../layouts/CitizenLayout.jsx';
import { useIncidentList, useIncident, useIncidentCommand } from '../incidents/hooks.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { VotePanel } from '../incidents/components/VotePanel.jsx';
import { STATUS_LABELS } from '../../shared/constants/incident.js';

export function CitizenDashboardPage() {
  const [selectedNearbyId, setSelectedNearbyId] = useState(null);
  const mineQuery = useIncidentList('mine');
  const nearbyQuery = useIncidentList('nearby');
  const selectedQuery = useIncident(selectedNearbyId, { enabled: Boolean(selectedNearbyId) });
  const voteCommands = useIncidentCommand(selectedNearbyId);

  const myIncidents = mineQuery.data?.pages?.flatMap((p) => p.data || []) || [];
  const nearbyIncidents = nearbyQuery.data?.pages?.flatMap((p) => p.data || []) || [];

  return (
    <CitizenLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">Citizen Emergency Workspace</h1>
            <p className="text-xs text-slate-500">Track your reports and corroborate nearby open incidents.</p>
          </div>
          <Link
            to="/citizen/report"
            className="px-4 py-2 rounded-control bg-coral-700 text-white text-xs font-bold hover:bg-coral-800"
          >
            + Report Incident / SOS
          </Link>
        </div>

        <section className="space-y-3">
          <h2 className="text-sm font-mono font-bold uppercase text-slate-700">My Reports ({myIncidents.length})</h2>
          <QueryState
            query={mineQuery}
            isEmpty={myIncidents.length === 0}
            empty={<div className="p-6 text-xs text-slate-500 border rounded-panel">You have not submitted any reports yet.</div>}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myIncidents.map((inc) => (
                <div key={inc.id} className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{inc.title}</span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-800">
                      {STATUS_LABELS[inc.status] || inc.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{inc.description}</p>
                  <div className="text-[11px] font-mono text-slate-500">
                    {inc.severity.toUpperCase()} · {inc.category} · Trust: {inc.trustState}
                    {inc.assignedTeamName ? ` · Team: ${inc.assignedTeamName}` : ''}
                  </div>
                  {inc.duplicateOf && (
                    <div className="text-[11px] text-amber-800 font-semibold">
                      Linked to primary incident #{String(inc.duplicateOf).slice(-6).toUpperCase()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </QueryState>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-mono font-bold uppercase text-slate-700">
            Nearby Open Incidents (Privacy-Projected · {nearbyIncidents.length})
          </h2>
          <QueryState
            query={nearbyQuery}
            isEmpty={nearbyIncidents.length === 0}
            empty={<div className="p-6 text-xs text-slate-500 border rounded-panel">No open nearby incidents.</div>}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {nearbyIncidents.map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => setSelectedNearbyId(inc.id)}
                  className={`text-left p-4 rounded-panel border space-y-1 ${
                    selectedNearbyId === inc.id ? 'border-blue-700 bg-blue-50/40' : 'border-line bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold uppercase">
                      {inc.category} · {inc.severity}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100">
                      {STATUS_LABELS[inc.status] || inc.status}
                    </span>
                  </div>
                  {inc.approxLocation && (
                    <div className="text-[11px] font-mono text-slate-500">
                      Approx area: {inc.approxLocation.lat}, {inc.approxLocation.lng}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </QueryState>

          {selectedNearbyId && selectedQuery.data && (
            <VotePanel incident={selectedQuery.data} commands={voteCommands} />
          )}
        </section>
      </div>
    </CitizenLayout>
  );
}

export default CitizenDashboardPage;
