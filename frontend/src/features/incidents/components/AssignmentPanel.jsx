import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { incidentsApi } from '../api.js';
import { qk } from '../../../lib/queryClient.js';
import { ReasonDialog } from '../../../shared/components/ReasonDialog.jsx';

export function AssignmentPanel({ incident, commands, onConflict }) {
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [reassignOpen, setReassignOpen] = useState(false);
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [error, setError] = useState('');

  const { data: teams = [] } = useQuery({
    queryKey: qk.teams({ near: incident?.location }),
    queryFn: () =>
      incidentsApi.eligibleTeams(
        incident?.location?.lng != null ? { lng: incident.location.lng, lat: incident.location.lat } : null
      ),
    enabled: Boolean(incident),
  });

  const isAssigned = Boolean(incident?.assignedTeam);
  const canAssign = ['reported', 'acknowledged', 'dispatched', 'in_progress'].includes(incident?.status);

  const handleAssign = async (reason = undefined) => {
    if (!selectedTeamId) return;
    setError('');
    try {
      await commands.assign.mutateAsync({
        teamId: selectedTeamId,
        expectedRevision: incident.revision,
        ...(reason ? { reason } : {}),
      });
      setSelectedTeamId('');
    } catch (err) {
      if (err?.status === 409) onConflict?.(err);
      setError(err?.message || 'Assignment failed');
    }
  };

  const handleUnassign = async (reason) => {
    setUnassignOpen(false);
    setError('');
    try {
      await commands.unassign.mutateAsync({ reason, expectedRevision: incident.revision });
    } catch (err) {
      if (err?.status === 409) onConflict?.(err);
      setError(err?.message || 'Unassign failed');
    }
  };

  return (
    <div className="p-4 rounded-panel border border-line dark:border-surfaceDark-border bg-white dark:bg-surfaceDark-panel space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-600">
          Rescue Assignment
        </h3>
        {incident?.assignedTeam && (
          <span className="text-xs font-semibold text-blue-700">
            Assigned: {incident.assignedTeam.name} ({incident.assignment?.method || 'eoc'})
          </span>
        )}
      </div>

      {canAssign && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            aria-label="Select eligible rescue team"
            className="flex-1 min-w-[200px] rounded-control border border-line bg-white dark:bg-ink-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">Select eligible rescue team…</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.activeAssignments} active
                {t.distanceMeters != null ? ` · ${(t.distanceMeters / 1000).toFixed(1)} km` : ''})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!selectedTeamId}
            onClick={() => (isAssigned ? setReassignOpen(true) : handleAssign())}
            className="px-3 py-1.5 rounded-control bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {isAssigned ? 'Reassign Team' : 'Assign Team'}
          </button>

          {incident?.status === 'dispatched' && (
            <button
              type="button"
              onClick={() => setUnassignOpen(true)}
              className="px-3 py-1.5 rounded-control border border-coral-300 text-coral-800 text-xs font-semibold"
            >
              Unassign
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-coral-700">
          {error}
        </p>
      )}

      <ReasonDialog
        open={reassignOpen}
        title="Reassign Rescue Team"
        description="A reason is required when reassigning an active incident."
        onConfirm={(r) => {
          setReassignOpen(false);
          handleAssign(r);
        }}
        onClose={() => setReassignOpen(false)}
      />

      <ReasonDialog
        open={unassignOpen}
        title="Unassign Rescue Team"
        description="Return this incident to acknowledged queue for re-dispatch."
        onConfirm={handleUnassign}
        onClose={() => setUnassignOpen(false)}
      />
    </div>
  );
}
