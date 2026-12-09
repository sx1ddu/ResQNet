import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import { verificationApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { AuthenticatedImage } from '../../shared/components/AuthenticatedImage.jsx';
import { ReasonDialog } from '../../shared/components/ReasonDialog.jsx';

export function VerificationQueuePage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('pending');
  const [selectedId, setSelectedId] = useState(null);
  const [rejectUserId, setRejectUserId] = useState(null);

  const listQuery = useQuery({
    queryKey: qk.verification.list({ status: statusFilter }),
    queryFn: () => verificationApi.list({ status: statusFilter }),
  });

  const detailQuery = useQuery({
    queryKey: qk.verification.detail(selectedId),
    queryFn: () => verificationApi.get(selectedId),
    enabled: Boolean(selectedId),
  });

  const decideMut = useMutation({
    mutationFn: ({ userId, decision, note }) => verificationApi.decide(userId, { decision, note }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['verification', 'list'] });
      queryClient.setQueryData(qk.verification.detail(updated.id), updated);
    },
  });

  const submissions = listQuery.data || [];
  const selected = detailQuery.data;

  return (
    <EOCLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-ink-950 dark:text-white">Organisation Verification Queue</h1>
            <p className="text-xs text-slate-500">Review registration documents for rescue teams, hospitals, and shelters.</p>
          </div>
          <select
            aria-label="Filter submissions by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setSelectedId(null);
            }}
            className="rounded-control border border-line bg-white dark:bg-ink-950 px-3 py-1.5 text-xs"
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="not_submitted">Not Submitted</option>
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2">
            <QueryState
              query={listQuery}
              isEmpty={submissions.length === 0}
              empty={<div className="p-6 text-center text-xs text-slate-500 border rounded-panel">No submissions in this status.</div>}
            >
              {submissions.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedId(u.id)}
                  className={`w-full text-left p-3.5 rounded-panel border transition-colors ${
                    selectedId === u.id ? 'border-blue-700 bg-blue-50/60 dark:bg-blue-900/40' : 'border-line bg-white dark:bg-surfaceDark-panel'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">{u.organizationName || u.name}</span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100">{u.role}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{u.email}</div>
                </button>
              ))}
            </QueryState>
          </div>

          <div className="lg:col-span-7">
            {selected ? (
              <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-4">
                <div>
                  <h2 className="text-base font-bold">{selected.organizationName || selected.name}</h2>
                  <p className="text-xs text-slate-500 font-mono">
                    {selected.email} · {selected.phone} · Status: {selected.verification?.status}
                  </p>
                </div>

                {selected.verification?.document?.fileName && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Document: {selected.verification.document.fileName}</div>
                    <AuthenticatedImage
                      url={verificationApi.documentUrl(selected.id)}
                      alt="Organisation verification document"
                      className="max-h-72 rounded-control border border-line"
                    />
                  </div>
                )}

                {selected.verification?.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={decideMut.isPending}
                      onClick={() => decideMut.mutate({ userId: selected.id, decision: 'approved' })}
                      className="px-4 py-2 rounded-control bg-teal-700 text-white text-xs font-semibold"
                    >
                      Approve Organisation
                    </button>
                    <button
                      type="button"
                      disabled={decideMut.isPending}
                      onClick={() => setRejectUserId(selected.id)}
                      className="px-4 py-2 rounded-control bg-coral-700 text-white text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {selected.verification?.history?.length > 0 && (
                  <div className="pt-3 border-t border-line space-y-1">
                    <div className="text-[11px] font-mono font-bold uppercase text-slate-500">History</div>
                    {selected.verification.history.map((h, i) => (
                      <div key={i} className="text-xs text-slate-600">
                        <span className="font-mono font-semibold">{h.status}</span> — {new Date(h.at).toLocaleString()}
                        {h.note ? ` (${h.note})` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed rounded-panel">
                Select an organisation submission to review details and documents.
              </div>
            )}
          </div>
        </div>
      </div>

      <ReasonDialog
        open={Boolean(rejectUserId)}
        title="Reject Organisation Verification"
        description="Provide a clear reason so the organisation can correct and resubmit."
        onConfirm={(note) => {
          const id = rejectUserId;
          setRejectUserId(null);
          decideMut.mutate({ userId: id, decision: 'rejected', note });
        }}
        onClose={() => setRejectUserId(null)}
      />
    </EOCLayout>
  );
}

export default VerificationQueuePage;
