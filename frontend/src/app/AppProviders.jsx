import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { createAppQueryClient } from '../lib/queryClient.js';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider.jsx';
import { RealtimeProvider } from '../features/realtime/RealtimeProvider.jsx';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.jsx';

const queryClient = createAppQueryClient();

function DemoModeBanner() {
  const { isDemoMode } = useAuth();
  if (!isDemoMode) return null;
  return (
    <div
      role="status"
      className="bg-amber-400 text-ink-950 text-[11px] font-mono font-bold text-center py-1 px-3 border-b border-amber-500"
    >
      PUBLIC DEMO ENVIRONMENT — NOT AN OPERATIONAL EMERGENCY SERVICE (CALL 112 IN REAL EMERGENCIES)
    </div>
  );
}

export function AppProviders({ children }) {
  return (
    <ErrorBoundary title="Application Error">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <RealtimeProvider>
              <DemoModeBanner />
              {children}
            </RealtimeProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
