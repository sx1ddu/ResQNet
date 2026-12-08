import { apiClient, setAccessToken } from '../../lib/apiClient.js';

export const authApi = {
  async login(payload) {
    const res = await apiClient.post('/auth/login', payload);
    setAccessToken(res.data.accessToken);
    return res.data;
  },
  async register(payload) {
    const res = await apiClient.post('/auth/register', payload);
    setAccessToken(res.data.accessToken);
    return res.data;
  },
  async logout() {
    await apiClient.post('/auth/logout');
    setAccessToken(null);
  },
  async logoutAll() {
    await apiClient.post('/auth/logout-all');
    setAccessToken(null);
  },
  async me() {
    const res = await apiClient.get('/auth/me');
    return res.data;
  },
  async sessions() {
    const res = await apiClient.get('/auth/sessions');
    return res.data;
  },
  async revokeSession(sid) {
    const res = await apiClient.delete(`/auth/sessions/${sid}`);
    return res.data;
  },
};
