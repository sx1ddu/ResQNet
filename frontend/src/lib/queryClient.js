import { QueryClient } from '@tanstack/react-query';
import { isRetryable } from './errorHandling.js';

export const qk = {
  me: () => ['auth', 'me'],
  sessions: () => ['auth', 'sessions'],
  incidents: {
    all: () => ['incidents'],
    list: (scope, filters = {}) => ['incidents', 'list', scope, filters],
    detail: (id) => ['incidents', 'detail', id],
    summary: () => ['incidents', 'summary'],
    duplicates: (id) => ['incidents', 'duplicates', id],
  },
  teams: (params = {}) => ['teams', params],
  facilities: {
    public: (p = {}) => ['facilities', 'public', p],
    list: (p = {}) => ['facilities', 'list', p],
    mine: () => ['facilities', 'mine'],
  },
  alerts: {
    active: () => ['alerts', 'active'],
  },
  verification: {
    list: (p = {}) => ['verification', 'list', p],
    detail: (userId) => ['verification', 'detail', userId],
  },
};

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15000,
        refetchOnWindowFocus: true,
        retry: (failureCount, err) => (isRetryable(err) ? failureCount < 2 : false),
      },
      mutations: {
        retry: false,
      },
    },
  });
}
