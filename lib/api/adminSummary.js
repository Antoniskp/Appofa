import { apiRequest } from './client.js';

export const adminSummaryAPI = {
  async getQueues() {
    const response = await apiRequest('/api/admin/queues');
    if (!response?.success || !response.data) throw new Error('Queue summary unavailable');
    return response.data;
  },
};
