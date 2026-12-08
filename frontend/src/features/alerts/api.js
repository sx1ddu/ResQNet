import { apiClient } from '../../lib/apiClient.js';

export const alertsApi = {
  async listActive() {
    const res = await apiClient.get('/alerts/active');
    return res.data;
  },
  async create(payload, idempotencyKey) {
    const res = await apiClient.post('/alerts', payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
    return res.data;
  },
  async dismiss(id) {
    const res = await apiClient.post(`/alerts/${id}/dismiss`);
    return res.data;
  },
};
