import React, { useState } from 'react';
import { useGeolocation } from '../../../shared/hooks/useGeolocation.js';

export function VotePanel({ incident, commands }) {
  const geo = useGeolocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const myVote = incident?.myVote || null;
  const summary = incident?.crowdSummary || { confirmCount: 0, disputeCount: 0 };
  // The server reports eligibility (role, verification, account age, voting window); distance is
  // only checked when a GPS fix is attached.
  const canVote = incident?.canVote !== false;

  const castVote = async (vote) => {
    setBusy(true);
    setError('');
    try {
      await commands.vote.mutateAsync({
        vote,
        ...(geo.coords ? { location: { lng: geo.coords.lng, lat: geo.coords.lat } } : {}),
      });
    } catch (err) {
      setError(err?.message || 'Unable to submit vote');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    setBusy(true);
    setError('');
    try {
      await commands.withdrawVote.mutateAsync();
    } catch (err) {
      setError(err?.message || 'Unable to withdraw vote');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono font-bold uppercase text-slate-600">Community Corroboration</span>
        <span className="text-xs font-mono">
          {summary.confirmCount} confirm · {summary.disputeCount} dispute
        </span>
      </div>
      {!canVote && !myVote && (
        <p className="text-xs text-slate-500">
          Voting is not available for this incident or account (votes require an account older than 24 hours and an open incident reported within the last 24 hours).
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={geo.requestFix}
          className="px-2.5 py-1 rounded-control border border-line text-[11px] font-mono"
        >
          {geo.coords ? 'GPS Attached (Full Weight)' : 'Attach GPS (Optional)'}
        </button>
        <button
          type="button"
          disabled={busy || !canVote}
          aria-pressed={myVote === 'confirm'}
          onClick={() => castVote('confirm')}
          className={`px-3 py-1.5 rounded-control text-xs font-semibold border ${
            myVote === 'confirm' ? 'bg-teal-700 text-white border-teal-700' : 'border-teal-300 text-teal-800'
          }`}
        >
          Confirm
        </button>
        <button
          type="button"
          disabled={busy || !canVote}
          aria-pressed={myVote === 'dispute'}
          onClick={() => castVote('dispute')}
          className={`px-3 py-1.5 rounded-control text-xs font-semibold border ${
            myVote === 'dispute' ? 'bg-coral-700 text-white border-coral-700' : 'border-coral-300 text-coral-800'
          }`}
        >
          Dispute
        </button>
        {myVote && (
          <button
            type="button"
            disabled={busy}
            onClick={handleWithdraw}
            className="px-2.5 py-1.5 rounded-control border border-line text-xs"
          >
            Withdraw
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-coral-700">
          {error}
        </p>
      )}
    </div>
  );
}
