import { apiRequest } from './client.js';
import { buildQueryEndpoint } from '../utils/queryString.js';

export const geoAdminAPI = {
  trackVisit: async (data) =>
    apiRequest('/api/admin/geo-stats/track', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  trackProductVisit: async (visitorId) =>
    apiRequest('/api/admin/geo-stats/product-track', {
      method: 'POST',
      body: JSON.stringify({ analyticsConsent: true, visitorId }),
    }),

  revokeProductAnalytics: async (visitorId) =>
    apiRequest('/api/admin/geo-stats/product-revoke', {
      method: 'POST',
      body: JSON.stringify({ visitorId }),
    }),

  getVisits: async (params = {}) =>
    apiRequest(buildQueryEndpoint('/api/admin/geo-stats/visits', params)),

  clearVisitsOlderThan: async (olderThanDays) =>
    apiRequest(buildQueryEndpoint('/api/admin/geo-stats/visits', { olderThanDays }), {
      method: 'DELETE',
    }),

  getCountries: async () =>
    apiRequest('/api/admin/geo-stats/countries'),

  listFunding: async () =>
    apiRequest('/api/admin/geo-stats/country-funding'),

  createFunding: async (data) =>
    apiRequest('/api/admin/geo-stats/country-funding', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateFunding: async (id, data) =>
    apiRequest(`/api/admin/geo-stats/country-funding/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteFunding: async (id) =>
    apiRequest(`/api/admin/geo-stats/country-funding/${id}`, {
      method: 'DELETE',
    }),
};
