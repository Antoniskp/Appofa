const { logFailure } = require('../utils/logFailure');
const { LocationRole, Location, User, GovernmentPosition, GovernmentCurrentHolder, UserLocationRole } = require('../models');
const locationRolesConfig = require('../../config/locationRoles.json');
const { getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');

// Maps LocationRole roleKey → universal positionTypeKey used in GovernmentPositions.
// This allows the sync to work for any country dynamically — the countryCode is read
// from the Location record at runtime instead of being hardcoded to Greece slugs.
const ROLE_KEY_TO_POSITION_TYPE = {
  president: 'head_of_state',
  prime_minister: 'prime_minister',
  parliament_speaker: 'parliament_speaker',
};

/**
 * Fire-and-forget sync: keeps GovernmentCurrentHolder records in sync with
 * country LocationRole assignments for national positions.
 *
 * @param {string} roleKey    - LocationRole roleKey (e.g. 'president')
 * @param {number|null} userId - User id to assign (null to clear)
 * @param {string} [countryCode='GR'] - ISO country code from the Location record
 */
async function syncLocationRoleToHolder(roleKey, userId, countryCode = 'GR') {
  try {
    const positionTypeKey = ROLE_KEY_TO_POSITION_TYPE[roleKey];
    if (!positionTypeKey) return;

    const position = await GovernmentPosition.findOne({
      where: { positionTypeKey, countryCode, scope: 'national' },
      attributes: ['id'],
    });
    if (!position) {
      console.warn(`syncLocationRoleToHolder: no position found for positionTypeKey=${positionTypeKey} countryCode=${countryCode}, skipping sync`);
      return;
    }

    // Delete all existing holders for this position (stale data should not be kept)
    await GovernmentCurrentHolder.destroy({ where: { positionId: position.id } });

    // Create a new active holder if someone is assigned
    if (userId) {
      await GovernmentCurrentHolder.create({
        positionId: position.id,
        userId,
        isActive: true,
      });
    }
  } catch (err) {
    logFailure('syncLocationRoleToHolder error (non-fatal):', err);
  }
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

/**
 * The public listing and assignment editor must use the same set of offices.
 * Returns an empty array for unknown tiers.
 */
const getRoleDefinitions = ({ type, slug }) => {
  const shared = locationRolesConfig.roles[type] || [];
  const extra = type === 'international' && locationRolesConfig.additionalRolesBySlug[slug];
  return [...shared, ...(Array.isArray(extra) ? extra : [])].sort((a, b) => a.order - b.order);
};

const groupAssignmentsByRoleKey = (assignments) => {
  const grouped = {};
  for (const assignment of assignments) {
    if (!grouped[assignment.roleKey]) grouped[assignment.roleKey] = [];
    grouped[assignment.roleKey].push(assignment);
  }
  return grouped;
};

// ---------------------------------------------------------------------------
// Controller functions
// ---------------------------------------------------------------------------

/**
 * GET /api/locations/:locationId/roles
 * Public endpoint.
 * Returns the predefined role definitions for the location's tier merged with
 * the current assignments stored in LocationRoles.
 */
exports.getRoles = async (req, res) => {
  try {
    const { locationId } = req.params;

    const location = await Location.findByPk(locationId, { attributes: ['id', 'type', 'code', 'slug'] });
    if (!location) {
      return res.status(404).json({ success: false, message: 'Location not found' });
    }

    const definitions = getRoleDefinitions(location);

    const assignments = await LocationRole.findAll({
      where: { locationId },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'slug', 'photo', 'bio'],
          required: false,
        },
      ],
    });

    // A term belongs to a particular office, country and holder.
    let assignmentRows = assignments;
    if (location.type === 'country' && location.code && assignments.some(row => row.userId && ROLE_KEY_TO_POSITION_TYPE[row.roleKey])) {
      const holders = await GovernmentCurrentHolder.findAll({
        where: { isActive: true, userId: assignments.map(row => row.userId).filter(Boolean) },
        attributes: ['userId', 'since'],
        include: [{ model: GovernmentPosition, as: 'position', required: true,
          where: { countryCode: location.code.toUpperCase(), scope: 'national', positionTypeKey: Object.values(ROLE_KEY_TO_POSITION_TYPE) },
          attributes: ['positionTypeKey'],
        }],
      });
      assignmentRows = assignments.map(row => {
        const holder = holders.find(item => item.userId === row.userId && item.position.positionTypeKey === ROLE_KEY_TO_POSITION_TYPE[row.roleKey]);
        return holder?.since ? { ...row.toJSON(), termStart: holder.since } : row;
      });
    }
    const assignmentsByRole = groupAssignmentsByRoleKey(assignmentRows);

    // Merge definitions with assignments
    const roles = definitions.map((def) => {
      const roleAssignments = (assignmentsByRole[def.key] || [])
        .slice()
        .sort((a, b) => (a.sortOrder - b.sortOrder) || (a.id - b.id));

      if (def.repeatable) {
        return {
          ...def,
          assignment: roleAssignments[0] || null,
          assignments: roleAssignments,
        };
      }

      return {
        ...def,
        assignment: roleAssignments[0] || null,
      };
    });

    return res.status(200).json({
      success: true,
      locationType: location.type,
      roles,
    });
  } catch (err) {
    logFailure('getRoles error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

/**
 * PUT /api/locations/:locationId/roles
 * Moderator/Admin only.
 * Body: { roles: [{ roleKey, userId? }, ...] }
 *
 * Bulk upsert: creates or updates LocationRole records for the location.
 * If userId is null, the slot is cleared (kept but unassigned).
 */
exports.upsertRoles = async (req, res) => {
  try {
    const { locationId } = req.params;
    const { roles } = req.body;

    if (!Array.isArray(roles)) {
      return res.status(400).json({ success: false, message: '"roles" must be an array' });
    }

    const location = await Location.findByPk(locationId, { attributes: ['id', 'type', 'code', 'slug'] });
    if (!location) {
      return res.status(404).json({ success: false, message: 'Location not found' });
    }

    if (req.user && req.user.role === 'moderator') {
      const assignments = await UserLocationRole.findAll({
        where: { userId: req.user.id, roleKey: 'moderator' },
        attributes: ['locationId'],
      });
      if (assignments.length === 0) {
        return res.status(403).json({ success: false, message: 'Moderator must have an assigned location.' });
      }
      const allowedIds = await getManageableLocationIdsFromAssignments(assignments);
      const allowedIdSet = new Set(allowedIds);
      if (!allowedIdSet.has(Number(locationId))) {
        return res.status(403).json({ success: false, message: 'Forbidden: location outside your scope.' });
      }
    }

    const definitions = getRoleDefinitions(location);
    const validKeys = new Set(definitions.map((d) => d.key));
    const defByKey = Object.fromEntries(definitions.map((d) => [d.key, d]));

    const normalizedEntries = [];

    // Validate each entry
    for (const entry of roles) {
      if (!entry.roleKey || typeof entry.roleKey !== 'string') {
        return res.status(400).json({ success: false, message: 'Each role entry must have a "roleKey" string' });
      }
      if (!validKeys.has(entry.roleKey)) {
        return res.status(400).json({
          success: false,
          message: `Invalid roleKey "${entry.roleKey}" for location type "${location.type}"`,
        });
      }
      const roleDef = defByKey[entry.roleKey];

      if (roleDef?.repeatable) {
        const rawUserIds = Array.isArray(entry.userIds)
          ? entry.userIds
          : (entry.userId != null ? [entry.userId] : []);
        const userIds = [...new Set(rawUserIds)]
          .map((id) => Number.parseInt(id, 10))
          .filter((id) => Number.isInteger(id) && id > 0);

        for (const userId of userIds) {
          const user = await User.findByPk(userId, { attributes: ['id'] });
          if (!user) {
            return res.status(400).json({ success: false, message: `User with id ${userId} not found` });
          }
        }

        normalizedEntries.push({ roleKey: entry.roleKey, userIds });
        continue;
      }

      if (entry.userId != null) {
        const userId = Number.parseInt(entry.userId, 10);
        if (!Number.isInteger(userId) || userId <= 0) {
          return res.status(400).json({ success: false, message: `Invalid userId for role "${entry.roleKey}"` });
        }
        const user = await User.findByPk(userId, { attributes: ['id'] });
        if (!user) {
          return res.status(400).json({ success: false, message: `User with id ${userId} not found` });
        }
        normalizedEntries.push({ roleKey: entry.roleKey, userId });
      } else {
        normalizedEntries.push({ roleKey: entry.roleKey, userId: null });
      }
    }

    // Upsert each role
    for (const entry of normalizedEntries) {
      const { roleKey } = entry;
      const roleDef = defByKey[roleKey];
      const sortOrder = defByKey[roleKey]?.order ?? 0;

      if (roleDef?.repeatable) {
        await LocationRole.destroy({ where: { locationId, roleKey } });
        for (let idx = 0; idx < entry.userIds.length; idx += 1) {
          const userId = entry.userIds[idx];
          await LocationRole.create({
            locationId,
            roleKey,
            userId,
            sortOrder: sortOrder * 100 + idx,
          });
        }
        continue;
      }

      const { userId = null } = entry;
      const [record] = await LocationRole.findOrCreate({
        where: { locationId, roleKey },
        defaults: { locationId, roleKey, userId, sortOrder },
      });

      if (record.userId !== userId) {
        record.userId = userId;
        await record.save();
      }

    }

    // Re-fetch with associations for the response
    const updated = await LocationRole.findAll({
      where: { locationId },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'slug', 'photo'],
          required: false,
        },
      ],
    });

    const assignmentsByRole = groupAssignmentsByRoleKey(updated);

    const mergedRoles = definitions.map((def) => {
      const roleAssignments = (assignmentsByRole[def.key] || [])
        .slice()
        .sort((a, b) => (a.sortOrder - b.sortOrder) || (a.id - b.id));

      if (def.repeatable) {
        return {
          ...def,
          assignment: roleAssignments[0] || null,
          assignments: roleAssignments,
        };
      }

      return {
        ...def,
        assignment: roleAssignments[0] || null,
      };
    });

    // Sync national roles to GovernmentCurrentHolder (fire-and-forget, country locations only)
    if (location.type === 'country') {
      const locationCountryCode = (location.code || 'GR').toUpperCase();
      for (const entry of normalizedEntries) {
        const { roleKey, userId } = entry;
        if (ROLE_KEY_TO_POSITION_TYPE[roleKey]) {
          syncLocationRoleToHolder(roleKey, userId || null, locationCountryCode)
            .catch((err) => logFailure('upsertRoles syncLocationRoleToHolder error:', err));
        }
      }
    }

    return res.status(200).json({ success: true, locationType: location.type, roles: mergedRoles });
  } catch (err) {
    logFailure('upsertRoles error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
