const { Op } = require('sequelize');
const { UserLocationRole } = require('../models');
const { getAncestorLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');

const REGIONAL_ADMIN = 'regional_admin';
const REGIONAL_LOCATION_TYPES = ['prefecture', 'electoral_district', 'municipality'];

async function canManage(user, locationId, transaction) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!['moderator', REGIONAL_ADMIN].includes(user.role)) return false;
  return !!await UserLocationRole.findOne({
    where: {
      userId: user.id, roleKey: user.role,
      locationId: { [Op.in]: await getAncestorLocationIds(locationId, true, transaction) },
    },
    transaction,
  });
}

async function getRegionalAdminLocationIds(user) {
  if (user?.role !== REGIONAL_ADMIN) return [];
  const assignments = await UserLocationRole.findAll({
    where: { userId: user.id, roleKey: REGIONAL_ADMIN },
    attributes: ['locationId'],
  });
  return getManageableLocationIdsFromAssignments(assignments);
}

async function canDelegateRegionalAdmin(user, locationId, transaction) {
  if (user?.role !== REGIONAL_ADMIN) return false;
  const ancestors = await getAncestorLocationIds(locationId, false, transaction);
  if (!ancestors.length) return false;
  return !!await UserLocationRole.findOne({
    where: { userId: user.id, roleKey: REGIONAL_ADMIN, locationId: { [Op.in]: ancestors } },
    transaction,
  });
}

module.exports = { canManage, getRegionalAdminLocationIds, canDelegateRegionalAdmin, REGIONAL_ADMIN, REGIONAL_LOCATION_TYPES };
