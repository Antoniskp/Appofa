import { apiRequest } from './client';
import { buildQueryEndpoint } from '../utils/queryString';

const base = '/api/feedback';

export const feedbackAPI = {
  list: (view, filters) => apiRequest(buildQueryEndpoint(view === 'community' ? base : base + '/' + view, filters)),
  create: (data) => apiRequest(base, { method: 'POST', body: JSON.stringify(data) }),
  vote: (id, voted) => apiRequest(base + '/' + id + '/vote', { method: 'PUT', body: JSON.stringify({ voted }) }),
  review: (id, data) => apiRequest(base + '/' + id + '/review', { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id) => apiRequest(base + '/' + id, { method: 'DELETE' }),
};
