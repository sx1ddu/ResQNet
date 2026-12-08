import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import FacilityLayout from '../../layouts/FacilityLayout.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { facilitiesApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { CapacityConsole } from './CapacityConsole.jsx';
import { LocationPicker } from '../reporting/LocationPicker.jsx';

export function FacilityDashboardPage({ facilityType }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isApproved = user?.verification?.status === 'approved';

  const mineQuery = useQuery({
    queryKey: qk.facilities.mine(),
    queryFn: () => facilitiesApi.mine(),
    enabled: isApproved,
    retry: (count, err) => (err?.status === 404 ? false : count < 2),
  });

  const [name, setName] = useState('');
  const [capacityTotal, setCapacityTotal] = useState(50);
  const [contactPhone, setContactPhone] = useState('');
  const [location, setLocation] = useState(null);
  const [formErr, setFormErr] = useState('');

  const createMut = useMutation({
    mutationFn: (payload) => facilitiesApi.create(payload),
    onSuccess: (created) => {
      queryClient.setQueryData(qk.facilities.mine(), created);
      queryClient.invalidateQueries({ queryKey: ['facilities', 'public'] });
    },
    onError: (err) => setFormErr(err?.message || 'Unable to register facility'),
  });

  const handleRegister = (e) => {
    e.preventDefault();
    setFormErr('');
    if (!location) {
      setFormErr('Please pick the facility location on the map.');
      return;
    }
    createMut.mutate({
      type: facilityType || user?.role || 'shelter',
      name: name.trim(),
      capacityTotal: Number(capacityTotal),
      contactPhone: contactPhone.trim() || undefined,
      location: { lng: location.lng, lat: location.lat, address: location.address || '' },
    });
  };

  const facility = mineQuery.data;
  const notCreatedYet = mineQuery.isError && mineQuery.error?.status === 404;

  return (
    <FacilityLayout facilityType={facilityType || user?.role}>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white capitalize">
            {facilityType || user?.role} Management Console
          </h1>
          <p className="text-xs text-slate-500">Manage live occupancy and operational status.</p>
        </div>

        {!isApproved && (
          <div role="status" className="p-4 rounded-panel border border-amber-300 bg-amber-50 text-amber-950 text-xs">
            Organisation verification status: <strong>{user?.verification?.status}</strong>. You can register and manage a facility once EOC approves your documents.
          </div>
        )}

        {isApproved && mineQuery.isPending && (
          <div className="p-6 text-xs font-mono text-slate-500">Loading facility…</div>
        )}

        {isApproved && mineQuery.isError && !notCreatedYet && (
          <div role="alert" className="p-4 rounded-panel border border-coral-300 bg-coral-50 text-coral-900 text-xs">
            Unable to load your facility: {mineQuery.error?.message}
          </div>
        )}

        {isApproved && notCreatedYet && (
          <form onSubmit={handleRegister} className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-4">
            <h2 className="text-base font-bold">Register Your Facility</h2>
            {formErr && <p className="text-xs text-coral-700">{formErr}</p>}
            <div>
              <label htmlFor="fac-reg-name" className="block text-xs font-semibold mb-1">Facility Name</label>
              <input
                id="fac-reg-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-control border border-line px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="fac-reg-cap" className="block text-xs font-semibold mb-1">Total Capacity</label>
                <input
                  id="fac-reg-cap"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={capacityTotal}
                  onChange={(e) => setCapacityTotal(e.target.value)}
                  className="w-full rounded-control border border-line px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="fac-reg-phone" className="block text-xs font-semibold mb-1">Contact Phone</label>
                <input
                  id="fac-reg-phone"
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-control border border-line px-3 py-2 text-sm"
                />
              </div>
            </div>
            <LocationPicker value={location} onChange={setLocation} />
            <button
              type="submit"
              disabled={createMut.isPending}
              className="px-4 py-2 rounded-control bg-blue-700 text-white text-xs font-semibold"
            >
              Register Facility
            </button>
          </form>
        )}

        {facility && <CapacityConsole facility={facility} />}
      </div>
    </FacilityLayout>
  );
}

export default FacilityDashboardPage;
