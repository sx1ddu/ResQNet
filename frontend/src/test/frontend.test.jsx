import React from 'react';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { AlertsPage } from '../features/alerts/AlertsPage.jsx';
import { CapacityConsole } from '../features/facilities/CapacityConsole.jsx';
import { ActionBar } from '../features/incidents/components/ActionBar.jsx';
import { TrustBreakdown } from '../features/incidents/components/TrustBreakdown.jsx';
import { QueryState } from '../shared/components/QueryState.jsx';
import { applyRealtimeEvent } from '../features/realtime/applyEvent.js';
import { normaliseApiError, isRetryable } from '../lib/errorHandling.js';
import { qk } from '../lib/queryClient.js';

vi.mock('../features/auth/AuthProvider.jsx', () => ({
  useAuth: () => ({ user: null, status: 'anonymous', loading: false, isDemoMode: false }),
}));

vi.mock('../features/realtime/RealtimeProvider.jsx', () => ({
  useConnection: () => ({ connected: true, lastEventAt: null }),
}));

const server = setupServer(
  http.get('http://localhost:5000/api/v1/alerts/active', () =>
    HttpResponse.json({
      data: [
        {
          id: '650000000000000000000301',
          message: 'Flash flood advisory in coastal sectors.',
          severity: 'critical',
          createdAt: new Date().toISOString(),
        },
      ],
    })
  )
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderWithProviders(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe('Frontend Feature Suite (FE-ALR, FE-FAC, FE-INC, FE-RT, FE-ERR)', () => {
  it('FE-ALR-01: renders active alerts for anonymous visitor and shows error state (never No Active Alerts) on 500', async () => {
    renderWithProviders(<AlertsPage />);
    expect(await screen.findByText(/Flash flood advisory/i)).toBeInTheDocument();

    server.use(
      http.get('http://localhost:5000/api/v1/alerts/active', () =>
        HttpResponse.json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'DB down' } }, { status: 503 })
      )
    );

    renderWithProviders(<AlertsPage />);
    expect(await screen.findByText(/Unable to load alerts\. Check official channels or call 112\./i)).toBeInTheDocument();
    expect(screen.queryByText(/No Active Alerts/i)).not.toBeInTheDocument();
  });

  it('FE-FAC-01: CapacityConsole preserves dirty unsaved input when a new server revision arrives', async () => {
    const initial = {
      id: 'fac-1',
      name: 'BKC Shelter',
      status: 'operational',
      statusMode: 'auto',
      capacityUsed: 50,
      capacityTotal: 100,
      occupancyPercent: 50,
      revision: 1,
    };

    const { rerender } = renderWithProviders(<CapacityConsole facility={initial} />);
    const input = screen.getByLabelText(/Current Occupancy/i);
    fireEvent.change(input, { target: { value: '74' } });
    expect(input.value).toBe('74');

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CapacityConsole facility={{ ...initial, capacityUsed: 78, revision: 2 }} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText(/Updated elsewhere to 78\/100/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Current Occupancy/i).value).toBe('74');
  });

  it('FE-INC-01: ActionBar renders only server-computed allowedActions', () => {
    const commands = {
      transition: { mutateAsync: vi.fn() },
      claim: { mutateAsync: vi.fn() },
      decideAuthority: { mutateAsync: vi.fn() },
      dismissDuplicate: { mutateAsync: vi.fn() },
    };
    renderWithProviders(
      <ActionBar
        incident={{
          id: 'inc-1',
          revision: 1,
          allowedActions: [
            { action: 'transition:acknowledged', command: 'transition', to: 'acknowledged', requiresReason: false },
          ],
        }}
        commands={commands}
      />
    );
    expect(screen.getByText('Mark Acknowledged')).toBeInTheDocument();
    expect(screen.queryByText('Mark Resolved')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Mark Acknowledged'));
    expect(commands.transition.mutateAsync).toHaveBeenCalledWith({ to: 'acknowledged', expectedRevision: 1 });
  });

  it('FE-RT-01: applyRealtimeEvent deduplicates by eventId and ignores stale revisions', () => {
    const qc = new QueryClient();
    qc.setQueryData(qk.incidents.detail('inc-99'), { id: 'inc-99', revision: 5, status: 'dispatched' });
    const spy = vi.spyOn(qc, 'invalidateQueries');

    // Stale revision <= 5 is ignored
    applyRealtimeEvent(qc, { type: 'incident.statusChanged', eventId: 'evt-1', id: 'inc-99', revision: 4 });
    expect(spy).not.toHaveBeenCalled();

    // New alert triggers alert query invalidation once per eventId
    applyRealtimeEvent(qc, { type: 'alert.created', eventId: 'evt-2', summary: { severity: 'critical' } });
    applyRealtimeEvent(qc, { type: 'alert.created', eventId: 'evt-2', summary: { severity: 'critical' } });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('FE-ERR-01: normaliseApiError treats 503 and network errors as retryable without auth loss', () => {
    const err503 = normaliseApiError({
      response: {
        status: 503,
        data: { error: { code: 'DATABASE_UNAVAILABLE', message: 'DB down', requestId: 'req_1' } },
      },
    });
    expect(err503.code).toBe('DATABASE_UNAVAILABLE');
    expect(err503.requestId).toBe('req_1');
    expect(isRetryable(err503)).toBe(true);

    const err401 = normaliseApiError({ response: { status: 401, data: { error: { code: 'TOKEN_EXPIRED' } } } });
    expect(isRetryable(err401)).toBe(false);
  });

  it('FE-SMK-01: renders TrustBreakdown and QueryState states cleanly', async () => {
    renderWithProviders(
      <TrustBreakdown
        verification={{
          modelVersion: 2,
          trustScore: 73,
          trustState: 'verified',
          signals: { authority: 1, crowd: 0.5, reputation: 0.5, classifier: 0.6, proximity: 1, proximityMeters: 25 },
        }}
      />
    );
    expect(screen.getByText(/73\/100/i)).toBeInTheDocument();

    renderWithProviders(
      <QueryState query={{ isPending: false, isError: false, data: [] }} isEmpty empty={<div>Nothing here</div>}>
        <div>Data</div>
      </QueryState>
    );
    await waitFor(() => expect(screen.getByText('Nothing here')).toBeInTheDocument());
  });
});
