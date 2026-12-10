'use strict';

const path = require('path');
const dbConfig = require('../config/database');
const { Op } = require('sequelize');
const { Organization, OrganizationMember, OrganizationAnalytics, Poll, Suggestion } = require('../models');
const { escapeLikePattern } = require('../utils/validators');
const { organizationSlugBase, findAvailableOrganizationSlug } = require('../utils/organizationSlug');

const { types: ORGANIZATION_TYPES } = require(path.resolve(__dirname, '../../config/organizationTypes.json'));

function generateSlug(name) {
  return findAvailableOrganizationSlug(organizationSlugBase(name), (slug) => (
    Organization.findOne({
      where: { [Op.or]: [{ slug }, { legacySlug: slug }] },
      attributes: ['id'],
    })
  ));
}

function buildSearchWhere(search) {
  if (!search || typeof search !== 'string') return {};
  const cleanSearch = search.trim();
  if (!cleanSearch) return {};

  const likeOp = dbConfig.getDialect() === 'postgres' ? Op.iLike : Op.like;
  const escaped = escapeLikePattern(cleanSearch);

  return {
    [Op.or]: [
      { name: { [likeOp]: `%${escaped}%` } },
      { description: { [likeOp]: `%${escaped}%` } },
    ],
  };
}

module.exports = {
  ORGANIZATION_TYPES,
  generateSlug,
  buildSearchWhere,
  recordAnalyticsSnapshot: async (organizationId) => {
    const [
      memberCount,
      activeMemberCount,
      pollCount,
      suggestionCount,
      officialPollCount,
      officialSuggestionCount,
    ] = await Promise.all([
      OrganizationMember.count({ where: { organizationId } }),
      OrganizationMember.count({ where: { organizationId, status: 'active' } }),
      Poll.count({ where: { organizationId } }),
      Suggestion.count({ where: { organizationId } }),
      Poll.count({ where: { organizationId, isOfficialPost: true } }),
      Suggestion.count({ where: { organizationId, isOfficialPost: true } }),
    ]);

    const date = new Date().toISOString().slice(0, 10);
    const [snapshot] = await OrganizationAnalytics.findOrCreate({
      where: { organizationId, date },
      defaults: { organizationId, date },
    });

    await snapshot.update({
      memberCount,
      activeMemberCount,
      pollCount,
      suggestionCount,
      officialPostCount: officialPollCount + officialSuggestionCount,
    });

    return snapshot;
  },
};