const { Op } = require('sequelize');
const { Organization, OrganizationMember } = require('../models');

const ORG_ADMIN_ROLES = ['owner', 'admin'];
const PLATFORM_PRIVILEGED_ROLES = ['admin', 'moderator'];

async function isActiveMember(organizationId, userId) {
  if (!organizationId || !userId) return false;

  const membership = await OrganizationMember.findOne({
    where: {
      organizationId,
      userId,
      status: 'active',
    },
    attributes: ['id'],
  });

  return !!membership;
}

async function isRepresentative(organization, userId, transaction) {
  if (!organization || !userId) return false;
  const party = organization.type === 'party';
  if (party && !organization.isVerified) return false;

  const membership = await OrganizationMember.findOne({
    where: {
      organizationId: organization.id,
      userId,
      status: 'active',
      ...(party ? { partyClaimId: { [Op.ne]: null } } : {}),
      role: {
        [Op.in]: ORG_ADMIN_ROLES,
      },
    },
    attributes: ['id'],
    transaction,
  });

  return !!membership;
}

async function isOrgAdmin(organizationId, userId, userRole) {
  if (PLATFORM_PRIVILEGED_ROLES.includes(userRole)) return true;
  if (!organizationId || !userId) return false;
  const organization = await Organization.findByPk(organizationId, { attributes: ['id', 'type', 'isVerified'] });
  return isRepresentative(organization, userId);
}

module.exports = {
  isRepresentative,
  isActiveMember,
  isOrgAdmin,
};
