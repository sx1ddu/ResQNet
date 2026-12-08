import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { facilitiesApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { useForm } from '../../shared/hooks/useForm.js';

export function CapacityConsole({ facility }) {
  const queryClient = useQueryClient();
  const { values, setField, isDirty, reset } = useForm({
    capacityUsed: facility?.capacityUsed ?? 0,
    capacityTotal: facility?.capacityTotal ?? 1,
  });

  const [conflictNotice, setConflictNotice] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Dirty-aware initialisation (F-42)
  useEffect(() => {
    if (!facility) return;
    if (!isDirty) {
      reset({
        capacityUsed: facility.capacityUsed,
        capacityTotal: facility.capacityTotal,
      });
      setConflictNotice(null);
    } else if (facility.capacityUsed !== values.capacityUsed) {
      setConflictNotice({
        latestUsed: facility.capacityUsed,
        latestTotal: facility.capacityTotal,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facility?.id, facility?.revision]);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3000);
  };

  const applySuccess = (updated) => {
    queryClient.setQueryData(qk.facilities.mine(), updated);
    queryClient.invalidateQueries({ queryKey: ['facilities', 'public'] });
    queryClient.invalidateQueries({ queryKey: ['facilities', 'list'] });
    reset({ capacityUsed: updated.capacityUsed, capacityTotal: updated.capacityTotal });
    setConflictNotice(null);
    showToast('Capacity updated.');
  };

  const occupancyMut = useMutation({
    mutationFn: (payload) => facilitiesApi.updateOccupancy(facility.id, payload),
    onSuccess: applySuccess,
  });

  const profileMut = useMutation({
    mutationFn: (payload) => facilitiesApi.updateProfile(facility.id, payload),
    onSuccess: applySuccess,
  });

  const handleSaveAbsolute = async (e) => {
    e.preventDefault();
    try {
      if (Number(values.capacityTotal) !== facility.capacityTotal) {
        await profileMut.mutateAsync({
          capacityTotal: Number(values.capacityTotal),
          expectedRevision: facility.revision,
        });
      }
      await occupancyMut.mutateAsync({
        capacityUsed: Number(values.capacityUsed),
        expectedRevision:
          Number(values.capacityTotal) !== facility.capacityTotal ? facility.revision + 1 : facility.revision,
      });
    } catch (err) {
      if (err?.status === 409) {
        queryClient.invalidateQueries({ queryKey: qk.facilities.mine() });
      }
    }
  };

  const handleDelta = (delta) => {
    occupancyMut.mutate({ delta, expectedRevision: facility.revision });
  };

  const handleToggleClosed = () => {
    const closing = facility.statusMode !== 'manual_closed';
    occupancyMut.mutate({ closed: closing, expectedRevision: facility.revision });
  };

  return (
    <div className="p-5 rounded-panel border border-line dark:border-surfaceDark-border bg-white dark:bg-surfaceDark-panel space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold">{facility.name}</h3>
          <p className="text-xs text-slate-500 font-mono">
            Status: <strong className="uppercase">{facility.status}</strong> · {facility.capacityUsed}/
            {facility.capacityTotal} ({facility.occupancyPercent}%)
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggleClosed}
          className={`px-3 py-1.5 rounded-control text-xs font-semibold border ${
            facility.statusMode === 'manual_closed'
              ? 'border-teal-300 bg-teal-50 text-teal-800'
              : 'border-coral-300 bg-coral-50 text-coral-800'
          }`}
        >
          {facility.statusMode === 'manual_closed' ? 'Reopen Facility' : 'Close Facility'}
        </button>
      </div>

      {conflictNotice && (
        <div role="status" className="p-3 rounded-control bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            Updated elsewhere to {conflictNotice.latestUsed}/{conflictNotice.latestTotal} — your unsaved value is{' '}
            {values.capacityUsed}.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                reset({ capacityUsed: conflictNotice.latestUsed, capacityTotal: conflictNotice.latestTotal });
                setConflictNotice(null);
              }}
              className="px-2 py-1 rounded-control bg-amber-700 text-white font-semibold"
            >
              Use latest
            </button>
            <button
              type="button"
              onClick={() => setConflictNotice(null)}
              className="px-2 py-1 rounded-control border border-amber-400 bg-white font-semibold"
            >
              Keep mine
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[-5, -1, 1, 5].map((delta) => (
          <button
            key={delta}
            type="button"
            disabled={occupancyMut.isPending}
            onClick={() => handleDelta(delta)}
            className="px-3 py-1.5 rounded-control border border-line text-xs font-mono font-bold hover:bg-slate-50"
          >
            {delta > 0 ? `+${delta}` : delta}
          </button>
        ))}
      </div>

      <form onSubmit={handleSaveAbsolute} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label htmlFor="fac-used" className="block text-xs font-semibold mb-1">
            Current Occupancy
          </label>
          <input
            id="fac-used"
            type="number"
            min={0}
            max={values.capacityTotal}
            value={values.capacityUsed}
            onChange={(e) => setField('capacityUsed', Number(e.target.value))}
            className="w-full rounded-control border border-line px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="fac-total" className="block text-xs font-semibold mb-1">
            Total Capacity
          </label>
          <input
            id="fac-total"
            type="number"
            min={Math.max(1, facility.capacityUsed)}
            max={100000}
            value={values.capacityTotal}
            onChange={(e) => setField('capacityTotal', Number(e.target.value))}
            className="w-full rounded-control border border-line px-3 py-1.5 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={occupancyMut.isPending || profileMut.isPending}
          className="px-4 py-2 rounded-control bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
        >
          Save Occupancy
        </button>
      </form>

      {(occupancyMut.error || profileMut.error) && (
        <p role="alert" className="text-xs text-coral-700">
          {occupancyMut.error?.message || profileMut.error?.message}
        </p>
      )}
      {toast && <p className="text-xs text-teal-700 font-semibold">{toast}</p>}
    </div>
  );
}
