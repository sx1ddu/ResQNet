import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSocket } from '../../lib/socketClient.js';
import { refreshAccessToken } from '../../lib/apiClient.js';
import { qk } from '../../lib/queryClient.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { applyRealtimeEvent } from './applyEvent.js';
import { LiveRegion } from '../../shared/components/LiveRegion.jsx';

const RealtimeContext = createContext({ connected: false, lastEventAt: null });

const SUBSCRIBED_EVENTS = [
  'incident.created',
  'incident.escalated',
  'incident.updated',
  'incident.statusChanged',
  'incident.assigned',
  'incident.duplicateSuggested',
  'incident.merged',
  'incident.verificationChanged',
  'facility.updated',
  'alert.created',
  'alert.dismissed',
  'user.verificationChanged',
  'session.revoked',
];

export function RealtimeProvider({ children }) {
  const queryClient = useQueryClient();
  const { clearSession, refreshMe } = useAuth();
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [announcement, setAnnouncement] = useState({ text: '', politeness: 'polite' });

  useEffect(() => {
    const socket = getSocket();

    const resync = () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: qk.alerts.active() });
      queryClient.invalidateQueries({ queryKey: ['facilities'], refetchType: 'active' });
    };

    const onConnect = () => {
      setConnected(true);
      resync();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onConnectError = async (err) => {
      setConnected(false);
      const msg = err?.message || '';
      if (msg === 'TOKEN_EXPIRED' || msg === 'TOKEN_INVALID') {
        try {
          await refreshAccessToken();
          socket.connect();
        } catch {
          // handled by refreshAccessToken callbacks
        }
      } else if (msg === 'SESSION_REVOKED' || msg === 'ACCOUNT_SUSPENDED') {
        clearSession('SESSION_REVOKED');
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);

    const handlers = {};
    for (const type of SUBSCRIBED_EVENTS) {
      handlers[type] = (evt) => {
        setLastEventAt(Date.now());
        applyRealtimeEvent(queryClient, evt, {
          onAuthRevoked: (reason) => clearSession(reason),
          onVerificationChanged: () => refreshMe().catch(() => {}),
          onLiveAnnounce: (text, politeness) => setAnnouncement({ text, politeness }),
        });
      };
      socket.on(type, handlers[type]);
    }

    socket.connect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      for (const type of SUBSCRIBED_EVENTS) {
        socket.off(type, handlers[type]);
      }
    };
  }, [queryClient, clearSession, refreshMe]);

  return (
    <RealtimeContext.Provider value={{ connected, lastEventAt }}>
      {children}
      <LiveRegion politeness={announcement.politeness} className="sr-only">
        {announcement.text}
      </LiveRegion>
    </RealtimeContext.Provider>
  );
}

export function useConnection() {
  return useContext(RealtimeContext);
}
