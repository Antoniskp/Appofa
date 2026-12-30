import { apiRequest } from './client.js';
import { buildQueryEndpoint } from '../utils/queryString.js';

/**
 * Suggestion & Solution API methods
 */
export const suggestionAPI = {
  getMapIssues: (params) => apiRequest(buildQueryEndpoint('/api/suggestions/map', params)),
  getMunicipalActivity: (locationId, filters) => apiRequest(buildQueryEndpoint(`/api/suggestions/municipal/${locationId}`, filters)),
  getNearby: (params) => apiRequest(buildQueryEndpoint('/api/suggestions/nearby', params)),
  getRecipients: (locationId) => apiRequest(buildQueryEndpoint('/api/suggestions/recipients', { locationId })),
  getProgress: (page = 1) => apiRequest(`/api/suggestions/progress?page=${page}`),
  updateProgress: (id, data) => apiRequest(`/api/suggestions/${id}/progress`, {
    method: 'PATCH', body: JSON.stringify(data),
  }),
  getAll: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/suggestions', params));
  },

  getById: async (id) => {
    return apiRequest(`/api/suggestions/${id}`);
  },

  create: async (data) => {
    return apiRequest('/api/suggestions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update: async (id, data) => {
    return apiRequest(`/api/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  delete: async (id) => {
    return apiRequest(`/api/suggestions/${id}`, {
      method: 'DELETE',
    });
  },

  getSolutions: async (suggestionId) => {
    return apiRequest(`/api/suggestions/${suggestionId}/solutions`);
  },

  createSolution: async (suggestionId, data) => {
    return apiRequest(`/api/suggestions/${suggestionId}/solutions`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  setSupport: (id, revision, supported) => apiRequest(`/api/suggestions/${id}/support`, {
    method: 'POST', body: JSON.stringify({ revision, supported }),
  }),

  voteSuggestion: async (suggestionId, value, identityVisibility = 'anonymous') => {
    return apiRequest(`/api/suggestions/${suggestionId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ value, identityVisibility }),
    });
  },

  voteSolution: async (solutionId, value, identityVisibility = 'anonymous') => {
    return apiRequest(`/api/solutions/${solutionId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ value, identityVisibility }),
    });
  },

  getCategoryCounts: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/suggestions/category-counts', params));
  },
};
