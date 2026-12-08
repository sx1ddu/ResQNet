import { apiClient } from '../../lib/apiClient.js';

export const verificationApi = {
  async list(params = {}) {
    const res = await apiClient.get('/verification/submissions', { params });
    return res.data;
  },
  async get(userId) {
    const res = await apiClient.get(`/verification/submissions/${userId}`);
    return res.data;
  },
  async decide(userId, payload) {
    const res = await apiClient.post(`/verification/submissions/${userId}/decision`, payload);
    return res.data;
  },
  async submitDocument(fileId) {
    const res = await apiClient.post('/me/verification-document', { fileId });
    return res.data;
  },
  documentUrl(userId) {
    return `/verification/submissions/${userId}/document`;
  },
};
