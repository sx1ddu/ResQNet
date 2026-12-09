import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import { alertsApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { useIdempotencyKey } from '../../shared/hooks/useIdempotencyKey.js';
import { QueryState } from '../../shared/components/QueryState.jsx';

export function BroadcastsPage() {
  const queryClient = useQueryClient();
  const { idempotencyKey, rotateKey } = useIdempotencyKey();
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState('warning');

  const query = useQuery({
    queryKey: qk.alerts.active(),
    queryFn: () => alertsApi.listActive(),
  });

  const createMut = useMutation({
    mutationFn: (payload) => alertsApi.create(payload, idempotencyKey),
    onSuccess: () => {
      setMessage('');
      rotateKey();
      queryClient.invalidateQueries({ queryKey: qk.alerts.active() });
    },
  });

  const dismissMut = useMutation({
    mutationFn: (id) => alertsApi.dismiss(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.alerts.active() });
    },
  });

  const alerts = query.data || [];

  const handleIssue = (e) => {
    e.preventDefault();
    createMut.mutate({ message: message.trim(), severity, expiresInHours: 24 });
  };

  return (
    <EOCLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">Emergency Public Broadcasts</h1>

        <form onSubmit={handleIssue} className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-3">
          <h2 className="text-sm font-bold">Issue New Broadcast</h2>
          <textarea
            rows={3}
            required
            minLength={5}
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-label="Broadcast message"
            placeholder="Write a clear public safety notice…"
            className="w-full rounded-control border border-line p-2.5 text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              aria-label="Broadcast severity"
              className="rounded-control border border-line px-3 py-1.5 text-xs bg-white"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
            <button
              type="submit"
              disabled={createMut.isPending}
              className="px-4 py-2 rounded-control bg-coral-700 text-white text-xs font-semibold"
            >
              Publish Broadcast
            </button>
          </div>
          {createMut.error && <p className="text-xs text-coral-700">{createMut.error.message}</p>}
        </form>

        <QueryState
          query={query}
          isEmpty={alerts.length === 0}
          empty={<div className="p-6 text-center text-xs text-slate-500 border rounded-panel">No active broadcasts.</div>}
        >
          <div className="space-y-3">
            {alerts.map((a) => (
              <div key={a.id} className="p-4 rounded-panel border border-line bg-white flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono uppercase font-bold text-slate-600">{a.severity}</div>
                  <p className="text-sm font-medium mt-0.5">{a.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissMut.mutate(a.id)}
                  className="shrink-0 px-3 py-1 rounded-control border border-line text-xs font-semibold hover:bg-slate-50"
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        </QueryState>
      </div>
    </EOCLayout>
  );
}

export default BroadcastsPage;
