import { apiRequest } from './client.js';

/**
 * Admin API methods
 */
export const adminAPI = {
  outreachList: (templatesOnly = false) => apiRequest('/api/admin/outreach' + (templatesOnly ? '?templates=1' : '')),
  outreachSearch: q => apiRequest('/api/admin/outreach/directory?' + new URLSearchParams({ q })),
  outreachSave: record => apiRequest('/api/admin/outreach' + (record.id ? '/' + record.id : ''), {
    method: record.id ? 'PUT' : 'POST', body: JSON.stringify(record),
  }),
  outreachDelete: record => apiRequest('/api/admin/outreach/' + record.id, {
    method: 'DELETE', body: JSON.stringify({ version: record.version }),
  }),
  getActivity: ({ action, q, page }) => apiRequest(`/api/admin/activity?${new URLSearchParams({ action, q, page })}`),
  getHealthStatus: async () => {
    return apiRequest('/api/admin/health');
  },

  getWorkerHealthStatus: async () => {
    return apiRequest('/api/admin/worker-status/health');
  },

  sendWorkerTestSnapshot: async (snapshot = null) => {
    return apiRequest('/api/admin/worker-status/test-snapshot', {
      method: 'POST',
      body: JSON.stringify({ snapshot }),
    });
  },

  getLegalWorkerStatus: async () => {
    return apiRequest('/api/admin/legal/worker');
  },

  importParliamentLaws: async (params = {}) => {
    return apiRequest('/api/admin/legal/import-parliament-laws', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  listWorkerTokens: async () => {
    return apiRequest('/api/admin/worker-tokens');
  },

  createWorkerToken: async (data) => {
    return apiRequest('/api/admin/worker-tokens', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  setWorkerLegalLibrary: async (tokenId, enabled) => {
    return apiRequest(`/api/admin/worker-tokens/${tokenId}/legal-library`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },

  revokeWorkerToken: async (tokenId) => {
    return apiRequest(`/api/admin/worker-tokens/${tokenId}/revoke`, {
      method: 'POST',
    });
  },

  // Returns aggregated onboarding funnel metrics (admin-only)
  getOnboardingFunnel: async (params = {}) => {
    const qs = new URLSearchParams();
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.goal) qs.set('goal', params.goal);
    const query = qs.toString();
    return apiRequest(`/api/admin/onboarding/funnel${query ? `?${query}` : ''}`);
  },

  // Returns concise onboarding context for a specific user (admin/moderator review UIs)
  getUserOnboardingContext: async (userId) => {
    return apiRequest(`/api/admin/users/${userId}/onboarding-context`);
  },
};
