import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider.jsx';
import { authApi } from '../auth/api.js';
import { incidentsApi } from '../incidents/api.js';
import { verificationApi } from '../verification/api.js';
import { qk } from '../../lib/queryClient.js';
import CitizenLayout from '../../layouts/CitizenLayout.jsx';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import RescueLayout from '../../layouts/RescueLayout.jsx';
import FacilityLayout from '../../layouts/FacilityLayout.jsx';

export function ProfilePage() {
  const { user, logoutAll, refreshMe } = useAuth();
  const queryClient = useQueryClient();
  const [uploadMsg, setUploadMsg] = useState('');
  const [uploadErr, setUploadErr] = useState('');

  const sessionsQuery = useQuery({
    queryKey: qk.sessions(),
    queryFn: () => authApi.sessions(),
  });

  const revokeMut = useMutation({
    mutationFn: (sid) => authApi.revokeSession(sid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.sessions() }),
  });

  const handleResubmitDoc = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadMsg('');
    setUploadErr('');
    try {
      const up = await incidentsApi.uploadFile(file, 'verification_document');
      await verificationApi.submitDocument(up.fileId);
      await refreshMe();
      setUploadMsg('Verification document submitted for EOC review.');
    } catch (err) {
      setUploadErr(err?.message || 'Unable to upload verification document');
    }
  };

  const canSubmitDoc = ['not_submitted', 'rejected'].includes(user?.verification?.status);

  const content = (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2">
        <h1 className="text-xl font-extrabold">{user?.name}</h1>
        <p className="text-xs font-mono text-slate-500">
          {user?.email} · Role: {user?.role} · Verification: {user?.verification?.status}
        </p>
        {user?.verification?.status === 'rejected' && user?.verification?.reviewNote && (
          <div className="p-3 rounded-control bg-coral-50 border border-coral-200 text-xs text-coral-900">
            Rejection reason: {user.verification.reviewNote}
          </div>
        )}
        {canSubmitDoc && (
          <div className="pt-2 space-y-1.5">
            <label htmlFor="verif-resubmit" className="block text-xs font-semibold">
              Submit / Resubmit Organisation Document (PNG, JPEG, or PDF)
            </label>
            <input
              id="verif-resubmit"
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              onChange={handleResubmitDoc}
              className="text-xs"
            />
            {uploadMsg && <p className="text-xs text-teal-700 font-semibold">{uploadMsg}</p>}
            {uploadErr && <p className="text-xs text-coral-700">{uploadErr}</p>}
          </div>
        )}
      </div>

      <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Active Sessions</h2>
          <button
            type="button"
            onClick={logoutAll}
            className="px-3 py-1 rounded-control border border-coral-300 text-coral-800 text-xs font-semibold"
          >
            Sign Out All Devices
          </button>
        </div>
        {(sessionsQuery.data || []).map((s) => (
          <div key={s.sid} className="flex items-center justify-between text-xs p-2.5 rounded-control border border-line">
            <div>
              <div className="font-mono font-semibold">
                {s.current ? 'Current Device' : 'Device Session'} ({s.sid.slice(0, 8)}…)
              </div>
              <div className="text-slate-500 truncate max-w-md">{s.userAgent || 'Unknown browser'}</div>
            </div>
            {!s.current && (
              <button
                type="button"
                onClick={() => revokeMut.mutate(s.sid)}
                className="px-2.5 py-1 rounded border border-line text-xs font-semibold hover:bg-slate-50"
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  if (['eoc', 'admin'].includes(user?.role)) return <EOCLayout>{content}</EOCLayout>;
  if (user?.role === 'rescue_team') return <RescueLayout>{content}</RescueLayout>;
  if (['hospital', 'shelter'].includes(user?.role)) return <FacilityLayout facilityType={user.role}>{content}</FacilityLayout>;
  return <CitizenLayout>{content}</CitizenLayout>;
}

export default ProfilePage;
