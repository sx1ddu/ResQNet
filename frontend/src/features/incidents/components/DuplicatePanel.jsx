import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { incidentsApi } from '../api.js';
import { qk } from '../../../lib/queryClient.js';
import { ReasonDialog } from '../../../shared/components/ReasonDialog.jsx';

export function DuplicatePanel({ incident, commands, onConflict }) {
  const [mergeTargetId, setMergeTargetId] = useState(null);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [error, setError] = useState('');

  const suggestion = incident?.duplicateSuggestion;
  const canMerge = ['reported', 'acknowledged'].includes(incident?.status);

  const { data: candidates = [] } = useQuery({
    queryKey: qk.incidents.duplicates(incident?.id),
    queryFn: () => incidentsApi.duplicateCandidates(incident.id),
    enabled: Boolean(incident?.id && canMerge),
  });

  if (!incident) return null;

  const handleMerge = async (reason) => {
    const targetId = mergeTargetId;
    setMergeTargetId(null);
    setError('');
    try {
      await commands.merge.mutateAsync({
        targetId,
        reason,
        expectedRevision: incident.revision,
      });
    } catch (err) {
      if (err?.status === 409) onConflict?.(err);
      setError(err?.message || 'Merge failed');
    }
  };

  const handleDismiss = async (reason) => {
    setDismissOpen(false);
    setError('');
    try {
      await commands.dismissDuplicate.mutateAsync({ reason, expectedRevision: incident.revision });
    } catch (err) {
      if (err?.status === 409) onConflict?.(err);
      setError(err?.message || 'Dismiss failed');
    }
  };

  return (
    <div className="p-4 rounded-panel border border-line dark:border-surfaceDark-border bg-white dark:bg-surfaceDark-panel space-y-3">
      <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-600">
        Duplicate Review
      </h3>

      {incident.status === 'merged' && incident.duplicateOf && (
        <div className="p-3 rounded-control bg-slate-100 text-xs flex items-center justify-between">
          <span>Merged into primary incident #{String(incident.duplicateOf).slice(-6).toUpperCase()}</span>
          <button
            type="button"
            onClick={() =>
              commands.unmerge.mutate({
                reason: 'Unmerged by EOC operator review',
                expectedRevision: incident.revision,
              })
            }
            className="px-2.5 py-1 rounded-control border border-line bg-white text-xs font-semibold"
          >
            Unmerge
          </button>
        </div>
      )}

      {suggestion?.status === 'open' && canMerge && (
        <div className="p-3 rounded-control bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
          <div className="text-xs font-semibold">
            Possible duplicate of #{String(suggestion.candidateId).slice(-6).toUpperCase()} (score{' '}
            {suggestion.score != null ? suggestion.score.toFixed(2) : 'legacy'})
          </div>
          {incident.type === 'sos' && (
            <p className="text-[11px] font-bold text-coral-700">
              Warning: This is an SOS report. Confirm carefully before merging.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMergeTargetId(String(suggestion.candidateId))}
              className="px-2.5 py-1 rounded-control bg-amber-700 text-white text-xs font-semibold"
            >
              Merge into Primary
            </button>
            <button
              type="button"
              onClick={() => setDismissOpen(true)}
              className="px-2.5 py-1 rounded-control border border-amber-400 bg-white text-xs font-semibold"
            >
              Not a Duplicate
            </button>
          </div>
        </div>
      )}

      {canMerge && candidates.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500">Nearby Incidents (within 500 m)</div>
          {candidates.slice(0, 5).map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs p-2 rounded-control border border-line">
              <div className="truncate pr-2">
                <span className="font-semibold">{c.title}</span>{' '}
                <span className="text-[11px] text-slate-500 font-mono">
                  ({c.distanceMeters}m · {c.status} · score {c.score.toFixed(2)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMergeTargetId(c.id)}
                className="shrink-0 px-2 py-1 rounded-control border border-line text-[11px] font-semibold hover:bg-slate-50"
              >
                Merge
              </button>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-coral-700">{error}</p>}

      <ReasonDialog
        open={Boolean(mergeTargetId)}
        title="Merge Duplicate Incident"
        description="Provide a reason to link this report to the selected primary incident."
        onConfirm={handleMerge}
        onClose={() => setMergeTargetId(null)}
      />
      <ReasonDialog
        open={dismissOpen}
        title="Dismiss Duplicate Suggestion"
        description="Explain why this incident is distinct."
        onConfirm={handleDismiss}
        onClose={() => setDismissOpen(false)}
      />
    </div>
  );
}
