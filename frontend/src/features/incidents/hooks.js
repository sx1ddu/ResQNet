import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { qk } from '../../lib/queryClient.js';
import { useConnection } from '../realtime/RealtimeProvider.jsx';
import { incidentsApi } from './api.js';

export function useIncidentList(scope, filters = {}, { enabled = true, pollWhenDisconnected = true } = {}) {
  const { connected } = useConnection();
  return useInfiniteQuery({
    queryKey: qk.incidents.list(scope, filters),
    queryFn: ({ pageParam, signal }) =>
      incidentsApi.list({ scope, cursor: pageParam || null, ...filters }, { signal }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.meta?.nextCursor || undefined,
    enabled,
    refetchInterval: () => {
      if (scope === 'nearby') return 60000;
      if (!pollWhenDisconnected) return false;
      return connected ? false : 30000;
    },
  });
}

export function useIncidentSummary({ enabled = true } = {}) {
  const { connected } = useConnection();
  return useQuery({
    queryKey: qk.incidents.summary(),
    queryFn: ({ signal }) => incidentsApi.summary({ signal }),
    enabled,
    refetchInterval: () => (connected ? false : 30000),
  });
}

export function useIncident(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: qk.incidents.detail(id),
    queryFn: ({ signal }) => incidentsApi.get(id, { signal }),
    enabled: Boolean(id) && enabled,
  });
}

export function useIncidentCommand(id) {
  const queryClient = useQueryClient();

  const updateIncidentCaches = (updated) => {
    if (!updated) return;
    queryClient.setQueryData(qk.incidents.detail(updated.id), updated);
    queryClient.setQueriesData({ queryKey: ['incidents', 'list'] }, (old) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((p) => ({
          ...p,
          data: (p.data || []).map((item) => (item.id === updated.id ? updated : item)),
        })),
      };
    });
    queryClient.invalidateQueries({ queryKey: qk.incidents.summary() });
  };

  return {
    transition: useMutation({
      mutationFn: (payload) => incidentsApi.transition(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    claim: useMutation({
      mutationFn: (payload) => incidentsApi.claim(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    assign: useMutation({
      mutationFn: (payload) => incidentsApi.assign(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    unassign: useMutation({
      mutationFn: (payload) => incidentsApi.unassign(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    decideAuthority: useMutation({
      mutationFn: (payload) => incidentsApi.decideAuthority(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    overrideSeverity: useMutation({
      mutationFn: (payload) => incidentsApi.overrideSeverity(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    overrideCategory: useMutation({
      mutationFn: (payload) => incidentsApi.overrideCategory(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    dismissDuplicate: useMutation({
      mutationFn: (payload) => incidentsApi.dismissDuplicate(id, payload),
      onSuccess: updateIncidentCaches,
    }),
    merge: useMutation({
      mutationFn: (payload) => incidentsApi.merge(id, payload),
      onSuccess: (updated) => {
        updateIncidentCaches(updated);
        queryClient.invalidateQueries({ queryKey: ['incidents', 'list'] });
      },
    }),
    unmerge: useMutation({
      mutationFn: (payload) => incidentsApi.unmerge(id, payload),
      onSuccess: (updated) => {
        updateIncidentCaches(updated);
        queryClient.invalidateQueries({ queryKey: ['incidents', 'list'] });
      },
    }),
    vote: useMutation({
      mutationFn: (payload) => incidentsApi.vote(id, payload),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: qk.incidents.detail(id) });
      },
    }),
    withdrawVote: useMutation({
      mutationFn: () => incidentsApi.withdrawVote(id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: qk.incidents.detail(id) });
      },
    }),
  };
}
