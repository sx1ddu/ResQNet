import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { alertsApi } from './api.js';
import { qk } from '../../lib/queryClient.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useConnection } from '../realtime/RealtimeProvider.jsx';
import PublicLayout from '../../layouts/PublicLayout.jsx';
import CitizenLayout from '../../layouts/CitizenLayout.jsx';
import EOCLayout from '../../layouts/EOCLayout.jsx';
import RescueLayout from '../../layouts/RescueLayout.jsx';
import FacilityLayout from '../../layouts/FacilityLayout.jsx';
import { QueryState } from '../../shared/components/QueryState.jsx';

export function AlertsPage() {
  const { user } = useAuth();
  const { connected } = useConnection();

  const query = useQuery({
    queryKey: qk.alerts.active(),
    queryFn: () => alertsApi.listActive(),
    refetchInterval: () => (connected ? false : 30000),
  });

  const alerts = query.data || [];

  const content = (
    <div className="max-w-4xl mx-auto space-y-6 py-4">
      <div>
        <div className="text-[11px] font-mono font-bold uppercase text-coral-700 tracking-wider mb-1">
          Public Safety Broadcasts
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-ink-950 dark:text-white tracking-tight">
          Active Emergency Alerts
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
          Official bulletins and high-priority public warnings currently active across the network.
        </p>
      </div>

      <QueryState
        query={query}
        isEmpty={alerts.length === 0}
        errorTitle="Unable to load alerts"
        errorMessage="Unable to load alerts. Check official channels or call 112."
        empty={
          <div className="p-10 text-center rounded-panel border border-dashed border-line bg-white dark:bg-surfaceDark-panel space-y-2">
            <h3 className="text-base font-bold text-ink-950 dark:text-white">No Active Alerts</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              There are currently no active high-risk emergency broadcasts. Follow standard preparedness guidance.
            </p>
          </div>
        }
      >
        <div className="space-y-4">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className={`p-5 rounded-panel border space-y-2 ${
                alert.severity === 'critical'
                  ? 'bg-coral-50 border-coral-300 text-coral-950'
                  : alert.severity === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-blue-50 border-blue-300 text-blue-950'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold uppercase">{alert.severity} Priority Broadcast</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/80 border border-current font-bold">
                  ACTIVE
                </span>
              </div>
              <p className="text-sm font-semibold">{alert.message}</p>
              <div className="text-[11px] font-mono opacity-75">
                Broadcast #{alert.id.slice(-6).toUpperCase()} · {new Date(alert.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </QueryState>
    </div>
  );

  if (!user) return <PublicLayout>{content}</PublicLayout>;
  if (['eoc', 'admin'].includes(user.role)) return <EOCLayout>{content}</EOCLayout>;
  if (user.role === 'rescue_team') return <RescueLayout>{content}</RescueLayout>;
  if (['hospital', 'shelter'].includes(user.role)) {
    return <FacilityLayout facilityType={user.role}>{content}</FacilityLayout>;
  }
  return <CitizenLayout>{content}</CitizenLayout>;
}

export default AlertsPage;
