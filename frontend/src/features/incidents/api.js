import { apiClient } from '../../lib/apiClient.js';

export const incidentsApi = {
  async create(payload, idempotencyKey) {
    const res = await apiClient.post('/incidents', payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return res.data;
  },
  async list({ scope = 'mine', cursor = null, limit = 25, ...filters } = {}, { signal } = {}) {
    const params = { scope, limit, ...filters };
    if (cursor) params.cursor = cursor;
    return apiClient.get('/incidents', { params, signal });
  },
  async summary({ signal } = {}) {
    const res = await apiClient.get('/incidents/summary', { signal });
    return res.data;
  },
  async get(id, { signal } = {}) {
    const res = await apiClient.get(`/incidents/${id}`, { signal });
    return res.data;
  },
  async transition(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/transitions`, payload);
    return res.data;
  },
  async claim(id, payload = {}) {
    const res = await apiClient.post(`/incidents/${id}/claim`, payload);
    return res.data;
  },
  async assign(id, payload) {
    const res = await apiClient.put(`/incidents/${id}/assignment`, payload);
    return res.data;
  },
  async unassign(id, payload) {
    const res = await apiClient.delete(`/incidents/${id}/assignment`, { data: payload });
    return res.data;
  },
  async vote(id, payload) {
    const res = await apiClient.put(`/incidents/${id}/votes/me`, payload);
    return res.data;
  },
  async withdrawVote(id) {
    const res = await apiClient.delete(`/incidents/${id}/votes/me`);
    return res.data;
  },
  async decideAuthority(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/authority-decisions`, payload);
    return res.data;
  },
  async overrideSeverity(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/severity-override`, payload);
    return res.data;
  },
  async overrideCategory(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/category-override`, payload);
    return res.data;
  },
  async duplicateCandidates(id) {
    const res = await apiClient.get(`/incidents/${id}/duplicate-candidates`);
    return res.data;
  },
  async dismissDuplicate(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/duplicate-suggestion/dismiss`, payload);
    return res.data;
  },
  async merge(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/merge`, payload);
    return res.data;
  },
  async unmerge(id, payload) {
    const res = await apiClient.post(`/incidents/${id}/unmerge`, payload);
    return res.data;
  },
  async eligibleTeams(near = null) {
    const params = { eligible: 'true' };
    if (near) params.near = `${near.lng},${near.lat}`;
    const res = await apiClient.get('/teams', { params });
    return res.data;
  },
  async classifyDraft(payload) {
    const res = await apiClient.post('/ai/classify', payload);
    return res.data;
  },
  async uploadFile(file, purpose) {
    const fd = new FormData();
    fd.append('purpose', purpose);
    fd.append('file', file);
    const res = await apiClient.post('/uploads', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
};
