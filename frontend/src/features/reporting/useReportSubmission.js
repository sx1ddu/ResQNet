import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { incidentsApi } from '../incidents/api.js';
import { qk } from '../../lib/queryClient.js';
import { useIdempotencyKey } from '../../shared/hooks/useIdempotencyKey.js';
import { isRetryable } from '../../lib/errorHandling.js';

const RETRY_DELAYS_MS = [1000, 3000, 7000];

export function useReportSubmission() {
  const queryClient = useQueryClient();
  const { idempotencyKey, rotateKey } = useIdempotencyKey();
  const [status, setStatus] = useState('idle'); // idle | sending | retrying | sent | error
  const [error, setError] = useState(null);
  const [createdIncident, setCreatedIncident] = useState(null);

  const submit = useCallback(
    async (payload) => {
      setStatus('sending');
      setError(null);

      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        try {
          const incident = await incidentsApi.create(payload, idempotencyKey);
          setCreatedIncident(incident);
          setStatus('sent');
          queryClient.invalidateQueries({ queryKey: qk.incidents.list('mine') });
          rotateKey();
          return incident;
        } catch (err) {
          if (isRetryable(err) && attempt < RETRY_DELAYS_MS.length) {
            setStatus('retrying');
            await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
            continue;
          }
          setError(err);
          setStatus('error');
          throw err;
        }
      }
      return null;
    },
    [idempotencyKey, queryClient, rotateKey]
  );

  return { submit, status, error, createdIncident, idempotencyKey };
}
