'use strict';

/**
 * Controller for managing platform-level location-scoped role assignments
 * (UserLocationRole join table).
 *
 * These are distinct from LocationRole (civic positions like mayor/governor).
 * Full admins can manage moderator and regional admin assignments.
 * Moderators can only manage moderator assignments within their scope.
 * Regional admins can manage regional assignments below their assigned locations.
 *
 * Endpoints (admin, or in-scope moderator):
 *   GET    /api/locations/:locationId/platform-roles   list assignments for a location
 *   POST   /api/locations/:locationId/platform-roles   add a new assignment
 *   DELETE /api/locations/:locationId/platform-roles/:id   remove one assignment
 */

const { UserLocationRole, User, Location, sequelize } = require('../models');
const { recordAdminActivity } = require('../services/adminActivityService');
const { getAncestorLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const { canDelegateRegionalAdmin, REGIONAL_ADMIN, REGIONAL_LOCATION_TYPES } = require('../services/locationManagementPermissions');

const ALLOWED_ROLE_KEYS = ['moderator', REGIONAL_ADMIN];
const regionalScopeMessage = 'Regional admins can only manage regional admin assignments in child locations.';

async function checkAssignmentScope(actor, locationId, roleKey) {
  if (actor.role !== REGIONAL_ADMIN) return checkModeratorScope(actor, locationId);
  if ((!roleKey || roleKey === REGIONAL_ADMIN) && await canDelegateRegionalAdmin(actor, locationId)) return null;
  return { status: 403, message: regionalScopeMessage };
}

async function lockAssignmentTarget(actor, targetId, locationId, transaction) {
  const lock = transaction.LOCK.UPDATE;
  if (actor.role !== REGIONAL_ADMIN) return User.findByPk(targetId, { transaction, lock });

  // Serialize delegation with role changes and assignment revocations. Lock the
  // users in the same order when two regional admins manage each other's grants.
  const users = await User.findAll({
    where: { id: [actor.id, targetId] }, order: [['id', 'ASC']], transaction, lock,
  });
  const currentActor = users.find(user => user.id === actor.id);
  if (!await canDelegateRegionalAdmin(currentActor, locationId, transaction)) {
    throw Object.assign(new Error(regionalScopeMessage), { status: 403 });
  }
  return users.find(user => user.id === targetId);
}

/**
 * For a moderator actor, return the set of manageable location IDs (their assigned
 * locations + all descendants).  Returns null for admins (no scope restriction).
 * Returns an empty array if the moderator has no assignments.
 *
 * @param {object} reqUser  - req.user from JWT middleware
 * @returns {Promise<number[]|null>}
 */
async function getModeratorAllowedIds(reqUser) {
  if (!reqUser || reqUser.role === 'admin') return null;

  const assignments = await UserLocationRole.findAll({
    where: { userId: reqUser.id, roleKey: 'moderator' },
    attributes: ['locationId'],
  });
  return getManageableLocationIdsFromAssignments(assignments);
}

/**
 * Returns a 403 response object if the moderator is not allowed to manage
 * the given locationId, or null if the check passes (or actor is admin).
 */
async function checkModeratorScope(reqUser, locationId) {
  const allowedIds = await getModeratorAllowedIds(reqUser);
  if (allowedIds === null) return null; // admin — no restriction

  if (allowedIds.length === 0) {
    return { status: 403, message: 'Moderator must have an assigned location.' };
  }
  if (!allowedIds.includes(Number(locationId))) {
    return { status: 403, message: 'Forbidden: location outside your scope.' };
  }
  return null;
}

/**
 * GET /api/locations/:locationId/platform-roles
 * Returns assignments the caller can manage at this location.
 */
exports.listAssignments = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const { locationId } = req.params;
    const parsedId = parseInt(locationId, 10);
    if (!Number.isInteger(parsedId) || parsedId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid location ID.' });
    }

    const scopeError = await checkAssignmentScope(req.user, parsedId);
    if (scopeError) {
      return res.status(scopeError.status).json({ success: false, message: scopeError.message });
    }

    const location = await Location.findByPk(parsedId, { attributes: ['id', 'name'] });
    if (!location) {
      return res.status(404).json({ success: false, message: 'Location not found.' });
    }

    const assignments = await UserLocationRole.findAll({
      where: { locationId: parsedId, ...(req.user.role !== 'admin' && { roleKey: req.user.role }) },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'slug'],
          required: true,
        },
      ],
      order: [['roleKey', 'ASC'], ['createdAt', 'ASC']],
    });

    return res.status(200).json({
      success: true,
      assignments: assignments.map((a) => ({
        id: a.id,
        userId: a.userId,
        locationId: a.locationId,
        roleKey: a.roleKey,
        createdAt: a.createdAt,
        user: a.user,
      })),
    });
  } catch (err) {
    console.error('listAssignments error:', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * POST /api/locations/:locationId/platform-roles
 * Admin or in-scope moderator.
 * Body: { userId, roleKey }
 *
 * Validates:
 * - roleKey must be in ALLOWED_ROLE_KEYS
 * - userId must exist
 * - For 'moderator': locationId must be an ancestor-or-self of user's homeLocationId
 * - Duplicate (userId, locationId, roleKey) is prevented (DB unique constraint + pre-check)
 * - Moderators may only assign within their own manageable scope
 *
 * Sets the user's global role to match the assignment without replacing an admin role.
 */
exports.addAssignment = async (req, res) => {
  try {
    const { locationId } = req.params;
    const { userId, roleKey } = req.body;

    const parsedLocationId = parseInt(locationId, 10);
    if (!Number.isInteger(parsedLocationId) || parsedLocationId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid location ID.' });
    }

    if (!roleKey || !ALLOWED_ROLE_KEYS.includes(roleKey)) {
      return res.status(400).json({
        success: false,
        message: `Invalid roleKey. Allowed values: ${ALLOWED_ROLE_KEYS.join(', ')}.`,
      });
    }

    if (roleKey === REGIONAL_ADMIN && req.user.role === 'moderator') {
      return res.status(403).json({ success: false, message: 'Moderators cannot assign regional admins.' });
    }

    const parsedUserId = parseInt(userId, 10);
    if (!Number.isInteger(parsedUserId) || parsedUserId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    // Moderator scope check: the target location must be within the actor's manageable scope
    const scopeError = await checkAssignmentScope(req.user, parsedLocationId, roleKey);
    if (scopeError) {
      return res.status(scopeError.status).json({ success: false, message: scopeError.message });
    }
    if (req.user.role === REGIONAL_ADMIN && req.user.id === parsedUserId) {
      return res.status(403).json({ success: false, message: 'You cannot create your own regional admin assignment.' });
    }

    const location = await Location.findByPk(parsedLocationId, { attributes: ['id', 'type'] });
    if (!location) {
      return res.status(404).json({ success: false, message: 'Location not found.' });
    }
    if (roleKey === REGIONAL_ADMIN && !REGIONAL_LOCATION_TYPES.includes(location.type)) {
      return res.status(400).json({ success: false, message: 'Select a region, electoral district, or municipality.' });
    }

    const user = await User.findByPk(parsedUserId, {
      attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'slug', 'homeLocationId', 'role'],
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Ancestor-chain validation for moderator assignments:
    // The assigned location must be the user's home location or one of its ancestors.
    if (roleKey === 'moderator') {
      if (!user.homeLocationId) {
        return res.status(400).json({
          success: false,
          message: 'User does not have a home location set. Set a home location first.',
        });
      }
      const ancestorIds = await getAncestorLocationIds(user.homeLocationId, true);
      if (!ancestorIds.includes(parsedLocationId)) {
        return res.status(400).json({
          success: false,
          message:
            'The assigned location must be the user\'s home location or one of its ancestor locations.',
        });
      }
    }

    // Duplicate check (DB constraint will also catch this, but provide a clear message)
    const existing = await UserLocationRole.findOne({
      where: { userId: parsedUserId, locationId: parsedLocationId, roleKey },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'This user already has this role assignment for the location.',
      });
    }

    const assignment = await sequelize.transaction(async transaction => {
      const target = await lockAssignmentTarget(req.user, parsedUserId, parsedLocationId, transaction);
      if (!target || target.disabledAt) return null;
      const previousRole = target.role;
      if (roleKey === REGIONAL_ADMIN && (target.claimStatus !== null || !['viewer', REGIONAL_ADMIN].includes(previousRole))) {
        throw Object.assign(new Error('Select a viewer account or an existing regional admin.'), { status: 409 });
      }
      if (roleKey === 'moderator' && previousRole === REGIONAL_ADMIN) {
        throw Object.assign(new Error('Change this account’s regional admin role before assigning it as a moderator.'), { status: 409 });
      }
      const row = await UserLocationRole.create({ userId: parsedUserId, locationId: parsedLocationId, roleKey }, { transaction });
      if (previousRole !== roleKey && previousRole !== 'admin') {
        await target.update({ role: roleKey }, { transaction });
      }
      await recordAdminActivity(req.user, 'location_role_granted', parsedUserId, {
        locationId: parsedLocationId, roleKey, previousRole, role: target.role,
      }, transaction);
      return row;
    });
    if (!assignment) return res.status(404).json({ success: false, message: 'User not found.' });

    return res.status(201).json({
      success: true,
      assignment: {
        id: assignment.id,
        userId: assignment.userId,
        locationId: assignment.locationId,
        roleKey: assignment.roleKey,
        createdAt: assignment.createdAt,
        user: {
          id: user.id,
          username: user.username,
          firstNameNative: user.firstNameNative,
          lastNameNative: user.lastNameNative,
          firstNameEn: user.firstNameEn,
          lastNameEn: user.lastNameEn,
          avatar: user.avatar,
          slug: user.slug,
        },
      },
    });
  } catch (err) {
    // Handle unique constraint violation gracefully
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        success: false,
        message: 'This user already has this role assignment for the location.',
      });
    }
    if (err.status === 403 || err.status === 409) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    console.error('addAssignment error:', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * DELETE /api/locations/:locationId/platform-roles/:assignmentId
 * Admin or in-scope moderator.
 * Removes one UserLocationRole record.
 *
 * If this was the user's last assignment for their current role, return them to 'viewer'.
 */
exports.removeAssignment = async (req, res) => {
  try {
    const { locationId, assignmentId } = req.params;
    const parsedLocationId = parseInt(locationId, 10);
    const parsedAssignmentId = parseInt(assignmentId, 10);

    if (!Number.isInteger(parsedLocationId) || parsedLocationId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid location ID.' });
    }
    if (!Number.isInteger(parsedAssignmentId) || parsedAssignmentId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid assignment ID.' });
    }

    // Moderator scope check: the target location must be within the actor's manageable scope
    const scopeError = await checkAssignmentScope(req.user, parsedLocationId);
    if (scopeError) {
      return res.status(scopeError.status).json({ success: false, message: scopeError.message });
    }

    const assignment = await UserLocationRole.findOne({
      where: {
        id: parsedAssignmentId,
        locationId: parsedLocationId,
        ...(req.user.role === REGIONAL_ADMIN && { roleKey: REGIONAL_ADMIN }),
      },
    });
    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Assignment not found.' });
    }

    const { userId, roleKey } = assignment;
    if (roleKey === REGIONAL_ADMIN && req.user.role === 'moderator') {
      return res.status(403).json({ success: false, message: 'Moderators cannot revoke regional admin assignments.' });
    }
    if (req.user.role === REGIONAL_ADMIN && req.user.id === userId) {
      return res.status(403).json({ success: false, message: 'You cannot revoke your own regional admin assignment.' });
    }
    const removed = await sequelize.transaction(async transaction => {
      const user = await lockAssignmentTarget(req.user, userId, parsedLocationId, transaction);
      const count = await UserLocationRole.destroy({ where: { id: parsedAssignmentId, locationId: parsedLocationId, roleKey }, transaction });
      if (!count) return false;
      const previousRole = user?.role;
      if (ALLOWED_ROLE_KEYS.includes(roleKey) && previousRole === roleKey) {
        const remaining = await UserLocationRole.count({ where: { userId, roleKey }, transaction });
        if (remaining === 0) await user.update({ role: 'viewer' }, { transaction });
      }
      await recordAdminActivity(req.user, 'location_role_revoked', userId, {
        locationId: parsedLocationId, roleKey, previousRole, role: user?.role,
      }, transaction);
      return true;
    });
    if (!removed) return res.status(404).json({ success: false, message: 'Assignment not found.' });

    return res.status(200).json({ success: true, message: 'Assignment removed.' });
  } catch (err) {
    if (err.status === 403) {
      return res.status(403).json({ success: false, message: err.message });
    }
    console.error('removeAssignment error:', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};
