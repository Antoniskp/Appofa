import { apiRequest } from './client.js';
import { buildQueryEndpoint } from '../utils/queryString.js';

export const civicQuestionAPI = {
  getCategories: async (params = {}) => apiRequest(buildQueryEndpoint('/api/civic-questions/categories', params)),
  getFeatured: async (params = {}) => apiRequest(buildQueryEndpoint('/api/civic-questions/featured', params)),
  getAll: async (params = {}) => {
    return apiRequest(buildQueryEndpoint('/api/civic-questions', params));
  },

  getById: async (id) => {
    return apiRequest(`/api/civic-questions/${id}`);
  },

  create: async (data) => {
    return apiRequest('/api/civic-questions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update: async (id, data) => {
    return apiRequest(`/api/civic-questions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  delete: async (id) => {
    return apiRequest(`/api/civic-questions/${id}`, {
      method: 'DELETE',
    });
  },

  vote: async (id, choice) => {
    return apiRequest(`/api/civic-questions/${id}/vote`, {
      method: 'POST',
      body: JSON.stringify({ choice }),
    });
  },

  getResults: async (id) => {
    return apiRequest(`/api/civic-questions/${id}/results`);
  },

  getConsultationPublisher: () => apiRequest('/api/civic-questions/consultations/publisher'),
  setConsultationPublisher: (id, name) => apiRequest(`/api/civic-questions/consultations/publishers/${id}`, {
    method: 'PUT', body: JSON.stringify({ name }),
  }),
  publishConsultation: (data) => apiRequest('/api/civic-questions/consultations', {
    method: 'POST', body: JSON.stringify(data),
  }),
  publishConsultationDecision: (id, data) => apiRequest(`/api/civic-questions/${id}/consultation-decision`, {
    method: 'POST', body: JSON.stringify(data),
  }),
  getConsultationEvaluation: (id) => apiRequest(`/api/civic-questions/${id}/consultation-evaluation`),
  evaluateConsultation: (id, choice) => apiRequest(`/api/civic-questions/${id}/consultation-evaluation`, {
    method: 'PUT', body: JSON.stringify({ choice }),
  }),
};
