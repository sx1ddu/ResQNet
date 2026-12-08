import React from 'react';
import { TRUST_LABELS } from '../../../shared/constants/incident.js';

export function TrustBreakdown({ verification }) {
  if (!verification) return null;
  const sig = verification.signals || {};
  const rows = [
    { label: 'Authority Decision (35%)', value: sig.authority },
    { label: 'Crowd Corroboration (25%)', value: sig.crowd },
    { label: 'Reporter Reputation (15%)', value: sig.reputation },
    { label: 'Classifier Signal (15%)', value: sig.classifier },
    {
      label: `Claimed Proximity (10%)${sig.proximityMeters != null ? ` · ${sig.proximityMeters}m` : ''}`,
      value: sig.proximity,
    },
  ];

  return (
    <div className="p-4 rounded-panel border border-line dark:border-surfaceDark-border bg-white dark:bg-surfaceDark-panel space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono font-bold uppercase text-slate-600">Trust Model v{verification.modelVersion || 2}</span>
        <span className="text-xs font-mono font-bold">
          {verification.trustScore}/100 · {TRUST_LABELS[verification.trustState] || verification.trustState}
        </span>
      </div>
      <div className="space-y-2">
        {rows.map((r) => {
          const pct = Math.round((r.value ?? 0.5) * 100);
          return (
            <div key={r.label} className="space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span>{r.label}</span>
                <span className="font-mono">{pct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-blue-700" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
