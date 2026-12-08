import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import { useIncidentList, useIncidentSummary, useIncident, useIncidentCommand } from '../incidents/hooks.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { ActionBar } from '../incidents/components/ActionBar.jsx';
import { AssignmentPanel } from '../incidents/components/AssignmentPanel.jsx';
import { DuplicatePanel } from '../incidents/components/DuplicatePanel.jsx';
import { TrustBreakdown } from '../incidents/components/TrustBreakdown.jsx';
import { ALL_STATUSES, SEVERITY_LEVELS, STATUS_LABELS } from '../../shared/constants/incident.js';

export function EOCDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get('status') || '';
  const severityFilter = searchParams.get('severity') || '';
  const selectedId = searchParams.get('selected') || '';

  const filters = {
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(severityFilter ? { severity: severityFilter } : {}),
  };

  const summaryQuery = useIncidentSummary();
  const listQuery = useIncidentList('all', filters);
  const detailQuery = useIncident(selectedId, { enabled: Boolean(selectedId) });
  const commands = useIncidentCommand(selectedId);

  const incidents = listQuery.data?.pages?.flatMap((p) => p.data || []) || [];
  const escalatedItems = [...incidents]
    .filter((i) => i.escalated)
    .sort((a, b) => (b.type === 'sos' ? 1 : 0) - (a.type === 'sos' ? 1 : 0));

  const summary = summaryQuery.data;
  const selected = detailQuery.data;

  const setFilterParam = (key, val) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set(key, val);
    else next.delete(key);
    setSearchParams(next);
  };

  return (
    <EOCLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">EOC Command Dashboard</h1>
            <p className="text-xs text-slate-500">Live situational awareness, escalation triage, and team dispatch.</p>
          </div>
          <div className="flex gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setFilterParam('status', e.target.value)}
              className="rounded-control border border-line bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s] || s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setFilterParam('severity', e.target.value)}
              className="rounded-control border border-line bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Severities</option>
              {SEVERITY_LEVELS.map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* KPI Strip from server /incidents/summary (F-41) */}
        <QueryState query={summaryQuery}>
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel">
                <div className="text-[11px] font-mono uppercase text-slate-500">Open Incidents</div>
                <div className="text-2xl font-extrabold mt-1">{summary.openTotal}</div>
              </div>
              <div className="p-4 rounded-panel border border-coral-300 bg-coral-50">
                <div className="text-[11px] font-mono uppercase text-coral-800">Unassigned SOS</div>
                <div className="text-2xl font-extrabold text-coral-900 mt-1">{summary.unassignedSos}</div>
              </div>
              <div className="p-4 rounded-panel border border-amber-300 bg-amber-50">
                <div className="text-[11px] font-mono uppercase text-amber-800">Escalated Queue</div>
                <div className="text-2xl font-extrabold text-amber-900 mt-1">{summary.escalatedOpen}</div>
              </div>
              <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel">
                <div className="text-[11px] font-mono uppercase text-slate-500">Pending Authority</div>
                <div className="text-2xl font-extrabold mt-1">{summary.pendingVerification}</div>
              </div>
            </div>
          )}
        </QueryState>

        {/* Escalation Strip */}
        {escalatedItems.length > 0 && (
          <div className="p-4 rounded-panel border border-coral-300 bg-coral-50/70 space-y-2">
            <div className="text-xs font-mono font-bold uppercase text-coral-800">
              Escalated Attention Required ({escalatedItems.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {escalatedItems.map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => setFilterParam('selected', inc.id)}
                  className="px-3 py-1.5 rounded-control bg-white border border-coral-300 text-xs font-semibold hover:bg-coral-100"
                >
                  {inc.type === 'sos' && <span className="text-coral-700 font-extrabold mr-1">[SOS]</span>}
                  {inc.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Incident Queue */}
          <div className="lg:col-span-5 space-y-2">
            <QueryState
              query={listQuery}
              isEmpty={incidents.length === 0}
              empty={<div className="p-6 text-center text-xs text-slate-500 border rounded-panel">No incidents match current filters.</div>}
            >
              {incidents.map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => setFilterParam('selected', inc.id)}
                  className={`w-full text-left p-3.5 rounded-panel border transition-colors ${
                    selectedId === inc.id ? 'border-blue-700 bg-blue-50/50' : 'border-line bg-white dark:bg-surfaceDark-panel'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold truncate">
                      {inc.type === 'sos' && (
                        <span className="inline-block mr-1.5 px-1.5 py-0.5 text-[10px] font-mono bg-coral-700 text-white rounded">
                          SOS
                        </span>
                      )}
                      {inc.title}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100">
                      {inc.severity}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 font-mono">
                    <span>{STATUS_LABELS[inc.status] || inc.status} · {inc.category}</span>
                    <span>Trust: {inc.verification?.trustState || 'unverified'}</span>
                  </div>
                  {inc.duplicateSuggestion?.status === 'open' && (
                    <div className="mt-1 text-[10px] font-mono text-amber-800 bg-amber-50 px-2 py-0.5 rounded inline-block">
                      Possible duplicate suggested
                    </div>
                  )}
                </button>
              ))}
              {listQuery.hasNextPage && (
                <button
                  type="button"
                  onClick={() => listQuery.fetchNextPage()}
                  disabled={listQuery.isFetchingNextPage}
                  className="w-full py-2 rounded-control border border-line text-xs font-semibold"
                >
                  {listQuery.isFetchingNextPage ? 'Loading more…' : 'Load more incidents'}
                </button>
              )}
            </QueryState>
          </div>

          {/* Inspector */}
          <div className="lg:col-span-7">
            {selectedId ? (
              <QueryState query={detailQuery}>
                {selected && (
                  <div className="space-y-4">
                    <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono text-slate-500">
                            Rev {selected.revision} · {selected.category} · {selected.severity.toUpperCase()}
                          </div>
                          <h2 className="text-lg font-extrabold">{selected.title}</h2>
                        </div>
                        <Link
                          to={`/eoc/incidents/${selected.id}`}
                          className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
                        >
                          Full Detail →
                        </Link>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{selected.description}</p>
                      <div className="text-xs font-mono text-slate-500">
                        AI Status: {selected.aiAnalysis?.status || 'skipped'} (
                        {selected.aiAnalysis?.provider === 'gemini' ? selected.aiAnalysis.model : 'rule-based triage'})
                      </div>
                      <ActionBar
                        incident={selected}
                        commands={commands}
                        onConflict={() => detailQuery.refetch()}
                      />
                    </div>

                    <AssignmentPanel
                      incident={selected}
                      commands={commands}
                      onConflict={() => detailQuery.refetch()}
                    />
                    <DuplicatePanel
                      incident={selected}
                      commands={commands}
                      onConflict={() => detailQuery.refetch()}
                    />
                    <TrustBreakdown verification={selected.verification} />
                  </div>
                )}
              </QueryState>
            ) : (
              <div className="p-10 text-center text-xs text-slate-500 border border-dashed rounded-panel">
                Select an incident from the queue to inspect details, assign teams, or review duplicates.
              </div>
            )}
          </div>
        </div>
      </div>
    </EOCLayout>
  );
}

export default EOCDashboardPage;
