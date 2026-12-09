import React, { useState } from 'react';
import { ReasonDialog } from '../../../shared/components/ReasonDialog.jsx';
import { RESOLUTION_CODES, STATUS_LABELS } from '../../../shared/constants/incident.js';

export function ActionBar({ incident, commands, onConflict }) {
  const [reasonAction, setReasonAction] = useState(null);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resCode, setResCode] = useState('assisted');
  const [resNote, setResNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const actions = incident?.allowedActions || [];
  if (actions.length === 0) return null;

  const handleExec = async (fn) => {
    setBusy(true);
    setErrMsg('');
    try {
      await fn();
    } catch (err) {
      if (err?.status === 409) {
        onConflict?.(err);
      }
      setErrMsg(err?.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const triggerAction = (act) => {
    if (act.command === 'transition' && act.to === 'resolved') {
      setResolveOpen(true);
      return;
    }
    if (act.requiresReason) {
      setReasonAction(act);
      return;
    }
    if (act.command === 'transition') {
      handleExec(() => commands.transition.mutateAsync({ to: act.to, expectedRevision: incident.revision }));
    } else if (act.command === 'claim') {
      handleExec(() => commands.claim.mutateAsync({ expectedRevision: incident.revision }));
    } else if (act.command === 'authority-decisions') {
      handleExec(() =>
        commands.decideAuthority.mutateAsync({ decision: act.decision, expectedRevision: incident.revision })
      );
    }
  };

  const handleReasonConfirm = async (reason) => {
    const act = reasonAction;
    setReasonAction(null);
    if (!act) return;
    if (act.command === 'transition') {
      await handleExec(() =>
        commands.transition.mutateAsync({ to: act.to, reason, expectedRevision: incident.revision })
      );
    } else if (act.command === 'authority-decisions') {
      await handleExec(() =>
        commands.decideAuthority.mutateAsync({
          decision: act.decision,
          note: reason,
          expectedRevision: incident.revision,
        })
      );
    } else if (act.command === 'duplicate-suggestion/dismiss') {
      await handleExec(() =>
        commands.dismissDuplicate.mutateAsync({ reason, expectedRevision: incident.revision })
      );
    }
  };

  const handleResolveSubmit = async (e) => {
    e.preventDefault();
    await handleExec(async () => {
      await commands.transition.mutateAsync({
        to: 'resolved',
        expectedRevision: incident.revision,
        resolution: {
          code: resCode,
          ...(resNote.trim() ? { note: resNote.trim() } : {}),
        },
      });
      setResolveOpen(false);
    });
  };

  const labelFor = (act) => {
    if (act.command === 'claim') return 'Claim Incident';
    if (act.command === 'authority-decisions') {
      return act.decision === 'confirmed' ? 'Confirm Authenticity' : 'Reject Report';
    }
    if (act.command === 'duplicate-suggestion/dismiss') return 'Dismiss Duplicate';
    if (act.command === 'transition') return `Mark ${STATUS_LABELS[act.to] || act.to}`;
    return act.action;
  };

  const actionable = actions.filter((a) =>
    ['transition', 'claim', 'authority-decisions', 'duplicate-suggestion/dismiss'].includes(a.command)
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {actionable.map((act) => (
          <button
            key={act.action}
            type="button"
            disabled={busy}
            onClick={() => triggerAction(act)}
            className={`px-3 py-1.5 rounded-control text-xs font-semibold border transition-colors ${
              act.to === 'rejected' || act.decision === 'rejected'
                ? 'border-coral-300 bg-coral-50 text-coral-800 hover:bg-coral-100'
                : act.to === 'resolved' || act.decision === 'confirmed'
                ? 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'
                : 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100'
            }`}
          >
            {labelFor(act)}
          </button>
        ))}
      </div>

      {errMsg && (
        <p role="alert" className="text-xs text-coral-700 font-medium">
          {errMsg}
        </p>
      )}

      <ReasonDialog
        open={Boolean(reasonAction)}
        title={reasonAction ? labelFor(reasonAction) : ''}
        description="Provide an audited operational reason for this state change."
        onConfirm={handleReasonConfirm}
        onClose={() => setReasonAction(null)}
      />

      {resolveOpen && (
        <form onSubmit={handleResolveSubmit} className="p-4 rounded-panel border border-teal-300 bg-teal-50/50 space-y-3">
          <div className="text-xs font-bold text-teal-900">Resolve Incident</div>
          <select
            aria-label="Resolution code"
            value={resCode}
            onChange={(e) => setResCode(e.target.value)}
            className="w-full rounded-control border border-line bg-white px-2.5 py-1.5 text-xs"
          >
            {RESOLUTION_CODES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <textarea
            aria-label="Resolution note"
            rows={2}
            value={resNote}
            onChange={(e) => setResNote(e.target.value)}
            placeholder="Resolution note (required for Other or False Alarm)…"
            className="w-full rounded-control border border-line bg-white p-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResolveOpen(false)} className="px-3 py-1 text-xs border rounded-control">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-3 py-1 text-xs bg-teal-700 text-white rounded-control font-semibold">
              Confirm Resolution
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
