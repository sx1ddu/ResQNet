import { apiClient } from '../../lib/apiClient.js';

export const assistantApi = {
  async sendMessage(payload) {
    const res = await apiClient.post('/assistant/messages', payload);
    return res.data;
  },
};
