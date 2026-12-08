import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import { useIncident, useIncidentCommand } from '../incidents/hooks.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { ActionBar } from '../incidents/components/ActionBar.jsx';
import { AssignmentPanel } from '../incidents/components/AssignmentPanel.jsx';
import { DuplicatePanel } from '../incidents/components/DuplicatePanel.jsx';
import { TrustBreakdown } from '../incidents/components/TrustBreakdown.jsx';
import { AuthenticatedImage } from '../../shared/components/AuthenticatedImage.jsx';
import { ReasonDialog } from '../../shared/components/ReasonDialog.jsx';
import { CATEGORIES, SEVERITY_LEVELS, STATUS_LABELS } from '../../shared/constants/incident.js';

export function EOCIncidentDetailPage() {
  const { id } = useParams();
  const query = useIncident(id);
  const commands = useIncidentCommand(id);
  const [sevTarget, setSevTarget] = useState(null);
  const [catTarget, setCatTarget] = useState(null);
  const [conflictMsg, setConflictMsg] = useState('');

  const inc = query.data;

  return (
    <EOCLayout>
      <div className="max-w-4xl mx-auto space-y-5">
        <Link to="/eoc" className="text-xs font-semibold text-blue-700 hover:underline">
          ← Back to EOC Dashboard
        </Link>

        {conflictMsg && (
          <div role="alert" className="p-3 rounded-control bg-amber-50 border border-amber-300 text-xs text-amber-950">
            {conflictMsg}
          </div>
        )}

        <QueryState query={query}>
          {inc && (
            <div className="space-y-5">
              <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      #{inc.id.slice(-6).toUpperCase()} · {STATUS_LABELS[inc.status] || inc.status} · Rev {inc.revision}
                    </div>
                    <h1 className="text-2xl font-extrabold">{inc.title}</h1>
                  </div>
                  <span className="px-2.5 py-1 rounded-control text-xs font-mono font-bold uppercase bg-coral-50 text-coral-900 border border-coral-200">
                    {inc.severity} ({inc.severityAssessment?.source})
                  </span>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300">{inc.description}</p>

                {inc.reporter && (
                  <div className="text-xs text-slate-500 font-mono">
                    Reporter: {inc.reporter.name} {inc.reporter.phone ? `· ${inc.reporter.phone}` : ''}
                  </div>
                )}

                <ActionBar
                  incident={inc}
                  commands={commands}
                  onConflict={() => {
                    setConflictMsg('Incident changed concurrently. Refreshed latest state.');
                    query.refetch();
                  }}
                />

                <div className="flex flex-wrap gap-3 pt-2 border-t border-line">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold">Override Severity:</span>
                    {SEVERITY_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSevTarget(lvl)}
                        className="px-2 py-1 rounded border border-line text-[11px] uppercase hover:bg-slate-50"
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold">Override Category:</span>
                    <select
                      aria-label="Override category"
                      value={inc.category}
                      onChange={(e) => setCatTarget(e.target.value)}
                      className="rounded border border-line px-2 py-1 text-xs bg-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <AssignmentPanel incident={inc} commands={commands} onConflict={() => query.refetch()} />
              <DuplicatePanel incident={inc} commands={commands} onConflict={() => query.refetch()} />
              <TrustBreakdown verification={inc.verification} />

              {inc.resourcePlan?.resources?.length > 0 && (
                <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2">
                  <div className="text-xs font-mono font-bold uppercase text-slate-600">
                    Suggested Resources (Rule Table v{inc.resourcePlan.rulesVersion}) · ETA {inc.resourcePlan.etaMinutes} min
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {inc.resourcePlan.resources.map((r, i) => (
                      <span key={i} className="px-2.5 py-1 rounded bg-slate-100 text-xs font-mono">
                        {r.qty}× {r.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {inc.attachments?.length > 0 && (
                <div className="p-4 rounded-panel border border-line bg-white space-y-2">
                  <div className="text-xs font-mono font-bold uppercase text-slate-600">Attachments</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {inc.attachments.map((a) => (
                      <AuthenticatedImage
                        key={a.fileId}
                        url={`/files/${a.fileId}`}
                        alt="Incident attachment"
                        className="rounded-control border border-line max-h-48 object-cover"
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2">
                <div className="text-xs font-mono font-bold uppercase text-slate-600">Audit Timeline</div>
                {(inc.timeline || []).map((t, idx) => (
                  <div key={idx} className="text-xs border-l-2 border-blue-200 pl-3 py-1">
                    <span className="font-mono font-semibold">{t.eventType}</span>
                    {t.fromStatus && t.toStatus ? ` (${t.fromStatus} → ${t.toStatus})` : ''} · {t.actorRole} ·{' '}
                    {new Date(t.at).toLocaleString()}
                    {t.reason && <div className="text-slate-600 mt-0.5">Reason: {t.reason}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </QueryState>
      </div>

      <ReasonDialog
        open={Boolean(sevTarget)}
        title={`Override Severity to ${sevTarget?.toUpperCase()}`}
        onConfirm={(reason) => {
          const val = sevTarget;
          setSevTarget(null);
          commands.overrideSeverity.mutate({ severity: val, reason, expectedRevision: inc.revision });
        }}
        onClose={() => setSevTarget(null)}
      />

      <ReasonDialog
        open={Boolean(catTarget)}
        title={`Override Category to ${catTarget}`}
        onConfirm={(reason) => {
          const val = catTarget;
          setCatTarget(null);
          commands.overrideCategory.mutate({ category: val, reason, expectedRevision: inc.revision });
        }}
        onClose={() => setCatTarget(null)}
      />
    </EOCLayout>
  );
}

export default EOCIncidentDetailPage;
