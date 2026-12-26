import { apiRequest } from './client.js';

/**
 * Comment API methods
 */
export const commentAPI = {
  getComments: async (entityType, entityId, { before, targetId, signal } = {}) => {
    const query = new URLSearchParams({ entityType, entityId });
    if (before) query.set('before', before);
    if (targetId) query.set('targetId', targetId);
    return apiRequest(`/api/comments?${query}`, { signal, cache: 'no-store' });
  },
  createComment: async (data) => {
    const { files, ...fields } = data;
    if (!files?.length) return apiRequest('/api/comments', { method: 'POST', body: JSON.stringify(fields) });
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value != null) body.append(key, value);
    }
    for (const file of files) body.append('files', file);
    return apiRequest('/api/comments', { method: 'POST', body });
  },
  hideComment: async (id) => {
    return apiRequest(`/api/comments/${id}/hide`, { method: 'PATCH' });
  },
  unhideComment: async (id) => {
    return apiRequest(`/api/comments/${id}/unhide`, { method: 'PATCH' });
  },
  deleteComment: async (id) => {
    return apiRequest(`/api/comments/${id}`, { method: 'DELETE' });
  },
  updateArticleCommentSettings: async (id, settings) => {
    return apiRequest(`/api/articles/${id}/comment-settings`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  },
  updatePollCommentSettings: async (id, settings) => {
    return apiRequest(`/api/polls/${id}/comment-settings`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  },
  updateUserProfileCommentSettings: async (id, settings) => {
    return apiRequest(`/api/users/${id}/profile-comment-settings`, {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  },
};
