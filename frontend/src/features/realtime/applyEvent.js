import { qk } from '../../lib/queryClient.js';
import { apiClient } from '../../lib/apiClient.js';

const seenEventIds = new Set();
const seenOrder = [];
const MAX_SEEN = 500;
const inFlightDetailFetches = new Map();

export function rememberEventId(eventId) {
  if (!eventId) return false;
  if (seenEventIds.has(eventId)) return true;
  seenEventIds.add(eventId);
  seenOrder.push(eventId);
  if (seenOrder.length > MAX_SEEN) {
    const oldest = seenOrder.shift();
    seenEventIds.delete(oldest);
  }
  return false;
}

function patchIncidentInLists(queryClient, id, updater) {
  queryClient.setQueriesData({ queryKey: ['incidents', 'list'] }, (old) => {
    if (!old) return old;
    if (Array.isArray(old.pages)) {
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          data: (page.data || []).map((item) => (item.id === id ? updater(item) : item)),
        })),
      };
    }
    return old;
  });
}

function fetchIncidentCoalesced(queryClient, id) {
  const state = queryClient.getQueryState(qk.incidents.detail(id));
  if (!state) return;
  if (inFlightDetailFetches.has(id)) return;

  const p = apiClient
    .get(`/incidents/${id}`)
    .then((res) => {
      queryClient.setQueryData(qk.incidents.detail(id), res.data);
      patchIncidentInLists(queryClient, id, () => res.data);
    })
    .catch(() => {})
    .finally(() => {
      inFlightDetailFetches.delete(id);
    });
  inFlightDetailFetches.set(id, p);
}

export function applyRealtimeEvent(queryClient, evt, { onAuthRevoked, onVerificationChanged, onLiveAnnounce } = {}) {
  if (!evt || !evt.type) return;
  if (evt.eventId && rememberEventId(evt.eventId)) return;

  const cachedDetail = evt.id ? queryClient.getQueryData(qk.incidents.detail(evt.id)) : null;
  if (cachedDetail && evt.revision !== undefined && evt.revision <= (cachedDetail.revision ?? -1)) {
    return;
  }

  switch (evt.type) {
    case 'incident.created':
    case 'incident.escalated': {
      queryClient.invalidateQueries({ queryKey: qk.incidents.summary() });
      queryClient.invalidateQueries({ queryKey: ['incidents', 'list'], refetchType: 'active' });
      if (evt.type === 'incident.escalated' && onLiveAnnounce) {
        onLiveAnnounce('New escalated SOS or critical incident reported.', 'assertive');
      }
      break;
    }
    case 'incident.updated':
    case 'incident.statusChanged':
    case 'incident.assigned':
    case 'incident.merged':
    case 'incident.verificationChanged': {
      if (evt.summary && evt.id) {
        patchIncidentInLists(queryClient, evt.id, (item) => ({
          ...item,
          ...(evt.summary.status ? { status: evt.summary.status } : {}),
          ...(evt.summary.severity ? { severity: evt.summary.severity } : {}),
          ...(evt.summary.trustState ? { trustState: evt.summary.trustState } : {}),
          ...(evt.revision !== undefined ? { revision: evt.revision } : {}),
        }));
      }
      if (evt.id) {
        fetchIncidentCoalesced(queryClient, evt.id);
      }
      // Status/assignment changes can move an incident in or out of a scope (e.g. it leaves the
      // claimable list once another team claims it), so active lists are refetched.
      if (['incident.statusChanged', 'incident.assigned', 'incident.merged'].includes(evt.type)) {
        queryClient.invalidateQueries({ queryKey: ['incidents', 'list'], refetchType: 'active' });
      }
      queryClient.invalidateQueries({ queryKey: qk.incidents.summary() });
      if (evt.type === 'incident.assigned' && onLiveAnnounce) {
        onLiveAnnounce(
          evt.summary?.assigned ? 'New incident assignment received.' : 'Incident assignment updated.',
          'polite'
        );
      }
      break;
    }
    case 'incident.duplicateSuggested': {
      if (evt.id) fetchIncidentCoalesced(queryClient, evt.id);
      break;
    }
    case 'facility.updated': {
      queryClient.invalidateQueries({ queryKey: ['facilities', 'public'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['facilities', 'list'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: qk.facilities.mine(), refetchType: 'active' });
      break;
    }
    case 'alert.created':
    case 'alert.dismissed': {
      queryClient.invalidateQueries({ queryKey: qk.alerts.active() });
      if (evt.type === 'alert.created' && onLiveAnnounce) {
        onLiveAnnounce(
          'New emergency safety broadcast issued.',
          evt.summary?.severity === 'critical' ? 'assertive' : 'polite'
        );
      }
      break;
    }
    case 'user.verificationChanged': {
      onVerificationChanged?.();
      break;
    }
    case 'session.revoked': {
      onAuthRevoked?.(evt.reason || 'revoked');
      break;
    }
    default:
      break;
  }
}
