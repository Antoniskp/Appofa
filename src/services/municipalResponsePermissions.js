const { Op } = require('sequelize');
const { Location, LocationRole } = require('../models');
const { getAncestorLocationIds } = require('../utils/locationUtils');
const { canManage } = require('./locationManagementPermissions');

async function canRespondForMunicipality(user, municipalityId, transaction) {
  if (!user) return false;
  if (await canManage(user, municipalityId, transaction)) return true;
  return Boolean(await LocationRole.findOne({
    where: { locationId: municipalityId, userId: user.id, roleKey: 'mayor', isActive: true },
    attributes: ['id'],
    transaction,
  }));
}

async function progressPublisher(user, proposal, transaction) {
  if (!user) return null;
  if (['admin', 'moderator'].includes(user.role)) return 'administrator';
  if (proposal.locationId && proposal.visibility === 'public' && !proposal.organizationId) {
    const ancestors = await getAncestorLocationIds(proposal.locationId, true, transaction);
    const municipalities = await Location.findAll({
      where: { id: { [Op.in]: ancestors }, type: 'municipality' },
      attributes: ['id'],
      transaction,
    });
    for (const municipality of municipalities) {
      if (await canRespondForMunicipality(user, municipality.id, transaction)) return 'municipalStaff';
    }
  }
  return proposal.authorId === user.id ? 'author' : null;
}

module.exports = { canRespondForMunicipality, progressPublisher };
