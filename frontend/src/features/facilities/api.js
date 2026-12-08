import { apiClient } from '../../lib/apiClient.js';

export const facilitiesApi = {
  async listPublic(params = {}) {
    const res = await apiClient.get('/facilities/public', { params });
    return res.data;
  },
  async list(params = {}) {
    const res = await apiClient.get('/facilities', { params });
    return res.data;
  },
  async mine() {
    const res = await apiClient.get('/facilities/mine');
    return res.data;
  },
  async create(payload) {
    const res = await apiClient.post('/facilities', payload);
    return res.data;
  },
  async updateProfile(id, payload) {
    const res = await apiClient.patch(`/facilities/${id}`, payload);
    return res.data;
  },
  async updateOccupancy(id, payload) {
    const res = await apiClient.put(`/facilities/${id}/occupancy`, payload);
    return res.data;
  },
};
