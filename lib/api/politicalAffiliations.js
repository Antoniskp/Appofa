import { confirmPolitics } from '../privacyConsent.js';
import { apiRequest } from './client.js';

function consentBody(data) {
  if (!confirmPolitics()) throw new Error('Η τοποθέτηση δεν αποθηκεύτηκε.');
  return JSON.stringify({ ...data, politicsConsent: true });
}

export const politicalAffiliationAPI = {
  /**
   * Get all political affiliations for a user.
   * @param {number} userId
   */
  getAll: async (userId) =>
    apiRequest(`/api/users/${userId}/political-affiliations`),

  /**
   * Add a political affiliation for a user.
   * @param {number} userId
   * @param {{ organizationId: number, endorsementLevel?: string }} data
   */
  add: async (userId, data) =>
    apiRequest(`/api/users/${userId}/political-affiliations`, {
      method: 'POST',
      body: consentBody(data),
    }),

  /**
   * Update the endorsement level of an existing affiliation.
   * @param {number} userId
   * @param {number} organizationId
   * @param {string} endorsementLevel
   */
  update: async (userId, organizationId, endorsementLevel) =>
    apiRequest(`/api/users/${userId}/political-affiliations/${organizationId}`, {
      method: 'PATCH',
      body: consentBody({ endorsementLevel }),
    }),

  /**
   * Remove a political affiliation.
   * @param {number} userId
   * @param {number} organizationId
   */
  remove: async (userId, organizationId) =>
    apiRequest(`/api/users/${userId}/political-affiliations/${organizationId}`, {
      method: 'DELETE',
    }),
};
