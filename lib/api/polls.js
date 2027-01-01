import { apiRequest } from './client.js';
import { buildQueryEndpoint } from '../utils/queryString.js';

/**
 * Poll API methods
 */
export const pollAPI = {
  uploadAttachment: async (file) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest('/api/polls/attachments', { method: 'POST', body });
  },
  removeStagedAttachment: (id) => apiRequest(`/api/polls/attachments/${id}`, { method: 'DELETE' }),
  getVotingIntention: () => apiRequest('/api/polls/voting-intention'),
  createVotingIntention: (data) => apiRequest('/api/polls/voting-intention', {
    method: 'POST', body: JSON.stringify(data),
  }),
  getAll: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/polls', params));
  },

  getMyVotedPolls: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/polls/my-voted', params));
  },

  getById: async (id) => {
    return apiRequest(`/api/polls/${id}`);
  },
  
  create: async (pollData) => {
    return apiRequest('/api/polls', {
      method: 'POST',
      body: JSON.stringify(pollData),
    });
  },
  
  update: async (id, pollData) => {
    return apiRequest(`/api/polls/${id}`, {
      method: 'PUT',
      body: JSON.stringify(pollData),
    });
  },
  
  delete: async (id) => {
    return apiRequest(`/api/polls/${id}`, {
      method: 'DELETE',
    });
  },
  
  withdrawVote: (id) => apiRequest('/api/polls/' + id + '/vote', { method: 'DELETE' }),

  vote: async (id, optionId, identityVisibility = 'anonymous') => {
    const { confirmPollVote } = await import('../../components/polls/VoteConsent.js');
    if (!await confirmPollVote(identityVisibility)) return null;
    return apiRequest(`/api/polls/${id}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId, identityVisibility, voteConsent: 'poll-v1' }),
    });
  },
  
  addOption: async (id, optionData) => {
    return apiRequest(`/api/polls/${id}/options`, {
      method: 'POST',
      body: JSON.stringify(optionData),
    });
  },
  
  getResults: async (id) => {
    return apiRequest(`/api/polls/${id}/results`);
  },

  exportData: async (id) => {
    return apiRequest(`/api/polls/${id}/export`);
  },

  getCategoryCounts: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/polls/category-counts', params));
  },
};
