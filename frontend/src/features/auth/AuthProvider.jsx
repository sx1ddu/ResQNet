import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshAccessToken, setAccessToken, setAuthCallbacks } from '../../lib/apiClient.js';
import { reconnectSocketWithFreshAuth } from '../../lib/socketClient.js';
import { authApi } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'authenticated' | 'anonymous'
  const [isDemoMode, setIsDemoMode] = useState(import.meta.env.VITE_DEMO_MODE === 'true');
  const [sessionNotice, setSessionNotice] = useState(null);

  // Tracks whether this tab currently holds a signed-in session. An anonymous visitor's first
  // refresh attempt also ends in 401; that must not wipe the query cache (previously
  // queryClient.clear() ran mid-request and left public pages such as /alerts stuck on "Loading…").
  const authenticatedRef = useRef(false);
  useEffect(() => {
    authenticatedRef.current = status === 'authenticated';
  }, [status]);

  const clearSession = useCallback(
    (reason = null) => {
      const wasAuthenticated = authenticatedRef.current;
      authenticatedRef.current = false;
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
      if (!wasAuthenticated) return;
      // Drop the previous user's data but keep observers attached: active (public) queries refetch.
      queryClient.resetQueries();
      if (reason === 'SESSION_REVOKED' || reason === 'reuse_detected') {
        setSessionNotice('Your session expired or was revoked. Please sign in again.');
      }
      reconnectSocketWithFreshAuth();
    },
    [queryClient]
  );

  useEffect(() => {
    setAuthCallbacks({
      onClear: clearSession,
      onUpdate: (_token, updatedUser) => {
        if (updatedUser) {
          setUser(updatedUser);
          setStatus('authenticated');
        }
      },
      onDemo: (flag) => setIsDemoMode(Boolean(flag)),
    });

    (async () => {
      try {
        const data = await refreshAccessToken();
        if (data?.user) {
          setUser(data.user);
          setStatus('authenticated');
        } else {
          const me = await authApi.me();
          setUser(me);
          setStatus('authenticated');
        }
      } catch {
        setAccessToken(null);
        setUser(null);
        setStatus('anonymous');
      }
    })();
  }, [clearSession]);

  const login = async (email, password) => {
    setSessionNotice(null);
    const data = await authApi.login({ email, password });
    authenticatedRef.current = true;
    setUser(data.user);
    setStatus('authenticated');
    reconnectSocketWithFreshAuth();
    return data.user;
  };

  const register = async (payload) => {
    setSessionNotice(null);
    const data = await authApi.register(payload);
    authenticatedRef.current = true;
    setUser(data.user);
    setStatus('authenticated');
    reconnectSocketWithFreshAuth();
    return data.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession(null);
    }
  };

  const logoutAll = async () => {
    try {
      await authApi.logoutAll();
    } finally {
      clearSession(null);
    }
  };

  const refreshMe = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        loading: status === 'loading',
        isDemoMode,
        sessionNotice,
        login,
        register,
        logout,
        logoutAll,
        refreshMe,
        clearSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
