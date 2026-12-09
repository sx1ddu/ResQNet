import React from 'react';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { AlertBanner } from '../components/alerts/AlertBanner.jsx';
import { VotePanel } from '../features/incidents/components/VotePanel.jsx';
import { SeverityPicker } from '../features/reporting/SeverityPicker.jsx';
import { applyRealtimeEvent } from '../features/realtime/applyEvent.js';

vi.mock('../features/realtime/RealtimeProvider.jsx', () => ({
  useConnection: () => ({ connected: true, lastEventAt: null }),
}));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function withQuery(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { qc, ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>) };
}

describe('QA frontend regressions', () => {
  it('QA-F1: AlertBanner shows a warning (not an empty all-clear) when the alerts request fails', async () => {
    server.use(http.get('http://localhost:5000/api/v1/alerts/active', () => HttpResponse.json({ error: { code: 'X' } }, { status: 503 })));
    withQuery(<AlertBanner />);
    expect(await screen.findByText(/Unable to check for active emergency alerts/i)).toBeInTheDocument();
  });

  it('QA-F1: AlertBanner renders nothing when there are genuinely no alerts', async () => {
    server.use(http.get('http://localhost:5000/api/v1/alerts/active', () => HttpResponse.json({ data: [] })));
    const { container, qc } = withQuery(<AlertBanner />);
    await vi.waitFor(() => expect(qc.getQueryState(['alerts', 'active'])?.status).toBe('success'));
    expect(container).toBeEmptyDOMElement();
  });

  it('QA-F5: VotePanel disables voting when the server says the caller cannot vote', () => {
    const commands = { vote: { mutateAsync: vi.fn() }, withdrawVote: { mutateAsync: vi.fn() } };
    render(<VotePanel incident={{ id: 'x', canVote: false, myVote: null, crowdSummary: { confirmCount: 2, disputeCount: 1 } }} commands={commands} />);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(screen.getByText(/2 confirm · 1 dispute/)).toBeInTheDocument();
  });

  it('QA-F5: VotePanel marks the caller\'s existing vote with aria-pressed', () => {
    const commands = { vote: { mutateAsync: vi.fn() }, withdrawVote: { mutateAsync: vi.fn() } };
    render(<VotePanel incident={{ id: 'x', canVote: true, myVote: 'dispute' }} commands={commands} />);
    expect(screen.getByRole('button', { name: 'Dispute' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });

  it('QA-F3: SeverityPicker is optional and exposes the selected level to assistive tech', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SeverityPicker value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /High/ }));
    expect(onChange).toHaveBeenCalledWith('high');
    rerender(<SeverityPicker value="high" onChange={onChange} />);
    expect(screen.getByRole('button', { name: /High/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /High/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('QA-F2: statusChanged invalidates active incident lists; duplicate deliveries are ignored', () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    const evt = { type: 'incident.statusChanged', eventId: 'evt_qa_1', id: 'inc1', revision: 3, summary: { status: 'dispatched' } };
    applyRealtimeEvent(qc, evt);
    const calls = spy.mock.calls.length;
    expect(spy.mock.calls.some(([arg]) => JSON.stringify(arg.queryKey) === JSON.stringify(['incidents', 'list']))).toBe(true);
    applyRealtimeEvent(qc, evt);
    expect(spy.mock.calls.length).toBe(calls);
  });
});
