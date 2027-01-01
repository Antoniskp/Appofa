'use strict';

const { Op, UniqueConstraintError } = require('sequelize');
const { canManage } = require('./locationManagementPermissions');
const { CandidateRegistration, Location, User, UserLocationRole } = require('../models');
const dbConfig = require('../config/database');
const { getDescendantLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const { PROFILE_VISIBILITY, getDiscoverableVisibilities } = require('../utils/profileVisibility');
const districtSlugs = require('../../config/map-data/electoral-district-location-slugs.json');

const FOUNDING_SOURCE = 'founding_initiative';

const POSITION_TYPES = new Set([
  'mayor',
  'parliamentary',
  'local_council',
  'county_council',
  'regional_council',
  'other',
]);

const STATUSES = new Set(['draft', 'submitted', 'approved', 'rejected', 'archived']);

const POSITION_TYPES_BY_LOCATION_TYPE = {
  international: ['other'],
  country: ['parliamentary', 'regional_council', 'other'],
  prefecture: ['county_council', 'regional_council', 'parliamentary', 'other'],
  electoral_district: ['parliamentary', 'other'],
  municipality: ['mayor', 'local_council', 'other'],
};

class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = 'ServiceError';
  }
}

function cleanString(value, maxLength = null) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function validateUrl(value) {
  const url = cleanString(value, 500);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Invalid protocol');
    }
    return parsed.toString();
  } catch {
    throw new ServiceError(400, 'Website URL must be a valid http(s) URL.');
  }
}

function normalizePositionType(positionType) {
  const normalized = cleanString(positionType, 80);
  if (!normalized || !POSITION_TYPES.has(normalized)) {
    throw new ServiceError(400, 'Invalid candidate position type.');
  }
  return normalized;
}

function getPositionTypesForLocationType(locationType) {
  return POSITION_TYPES_BY_LOCATION_TYPE[locationType] || ['other'];
}

function validatePositionForLocation(positionType, location) {
  const allowedTypes = getPositionTypesForLocationType(location?.type);
  if (!allowedTypes.includes(positionType)) {
    throw new ServiceError(400, 'This candidate position is not available for the selected location type.');
  }
}

async function assertUserCanRegisterAtLocation(userId, locationId, transaction) {
  const ok = await require('./pollAudience').canVote({
    voteRestriction: 'locals_only', localAudience: 'voter', requireModeratorVerification: true, locationId,
  }, userId, transaction);
  if (!ok) throw new ServiceError(403, 'Απαιτείται επιβεβαιωμένη ιδιότητα ψηφοφόρου στην περιοχή της υποψηφιότητας.');
}

function serializeRegistration(registration) {
  const data = registration.toJSON ? registration.toJSON() : registration;
  const candidate = data.candidate || null;
  return {
    ...data,
    candidate: candidate ? {
      id: candidate.id,
      username: candidate.username,
      firstNameNative: candidate.firstNameNative,
      lastNameNative: candidate.lastNameNative,
      firstNameEn: candidate.firstNameEn,
      lastNameEn: candidate.lastNameEn,
      nickname: candidate.nickname,
      avatar: candidate.avatar,
      avatarUrl: candidate.avatarUrl,
      avatarColor: candidate.avatarColor,
      photo: candidate.photo,
      bio: candidate.bio,
      isVerified: candidate.isVerified,
      slug: candidate.slug,
    } : null,
  };
}

function buildCandidateSearchWhere(search) {
  const term = cleanString(search, 100);
  if (!term) return null;
  const escaped = term.replace(/[%_\\]/g, '\\$&');
  const likeOp = dbConfig.getDialect() === 'postgres' ? Op.iLike : Op.like;
  return {
    [Op.or]: [
      { username: { [likeOp]: `%${escaped}%` } },
      { firstNameNative: { [likeOp]: `%${escaped}%` } },
      { lastNameNative: { [likeOp]: `%${escaped}%` } },
      { firstNameEn: { [likeOp]: `%${escaped}%` } },
      { lastNameEn: { [likeOp]: `%${escaped}%` } },
      { nickname: { [likeOp]: `%${escaped}%` } },
    ],
  };
}

async function createRegistration(userId, data) {
  if (data.source === FOUNDING_SOURCE) return createFoundingApplication(userId, data);

  const locationId = parseInt(data.locationId, 10);
  if (!Number.isInteger(locationId)) {
    throw new ServiceError(400, 'Location is required.');
  }

  const location = await Location.findByPk(locationId);
  if (!location) {
    throw new ServiceError(404, 'Location not found.');
  }

  const positionType = normalizePositionType(data.positionType);
  validatePositionForLocation(positionType, location);
  const electionCycle = cleanString(data.electionCycle, 80) || 'current';

  const existing = await CandidateRegistration.findOne({
    where: { userId, locationId, positionType, electionCycle },
  });
  if (existing && (existing.status !== 'archived' || existing.source !== null)) {
    throw new ServiceError(409, 'You already registered for this position in this location and election cycle.');
  }

  const payload = {
    userId,
    locationId,
    positionType,
    positionTitle: cleanString(data.positionTitle, 160),
    electionCycle,
    isIndependent: Boolean(data.isIndependent),
    slogan: cleanString(data.slogan, 180),
    platform: cleanString(data.platform, 5000),
    consultationCommitment: cleanString(data.consultationCommitment, 1500),
    websiteUrl: validateUrl(data.websiteUrl),
    contactEmail: cleanString(data.contactEmail, 255),
    status: 'submitted',
    reviewedByUserId: null,
    reviewedAt: null,
    reviewNotes: null,
  };
  payload.partyName = payload.isIndependent ? null : cleanString(data.partyName, 160);

  const registration = await dbConfig.transaction(async transaction => {
    await assertUserCanRegisterAtLocation(userId, locationId, transaction);
    const record = existing
      ? await existing.update(payload, { transaction })
      : await CandidateRegistration.create(payload, { transaction });

    await User.update(
      { role: 'candidate', profileVisibility: PROFILE_VISIBILITY.PUBLIC },
      { transaction, where: {
        id: userId,
        role: { [Op.notIn]: ['admin', 'regional_admin', 'moderator', 'editor'] },
      } }
    );
    return record;
  });

  return getRegistrationById(registration.id, userId);
}

async function createFoundingApplication(userId, data) {
  const { districtSlug, acceptCommitment } = data;
  if (typeof districtSlug !== 'string' || !Object.hasOwn(districtSlugs, districtSlug)
    || districtSlugs[districtSlug] === 'district-state') {
    throw new ServiceError(400, 'Select a parliamentary electoral district.');
  }
  const consultationCommitment = typeof data.consultationCommitment === 'string'
    ? data.consultationCommitment.trim() : '';
  if (!consultationCommitment || consultationCommitment.length > 1500 || acceptCommitment !== true) {
    throw new ServiceError(400, 'A consultation commitment and confirmation are required.');
  }
  const contactEmail = cleanString(data.contactEmail);
  if (!contactEmail || contactEmail.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new ServiceError(400, 'Enter a valid contact email.');
  }

  // The map uses canonical slugs. Existing location records may have shorter
  // slugs or a suffix when the short slug is taken by another location type.
  const shortSlug = districtSlug.slice('gr-electoral-'.length);
  const locationSlugOptions = [districtSlug, shortSlug, `${shortSlug}-1`];
  if (shortSlug === 'cephalonia') locationSlugOptions.push('kefalonia');
  const locations = await Location.findAll({
    where: { slug: { [Op.in]: locationSlugOptions }, type: 'electoral_district' },
    attributes: ['id', 'slug'],
  });
  const location = locationSlugOptions
    .map(slug => locations.find(candidate => candidate.slug === slug))
    .find(Boolean);
  if (!location) throw new ServiceError(404, 'Electoral district not found.');

  const identity = { userId, locationId: location.id, positionType: 'parliamentary', electionCycle: 'current' };
  const payload = {
    source: FOUNDING_SOURCE,
    consultationCommitment,
    contactEmail,
    status: 'submitted',
    reviewedByUserId: null,
    reviewedAt: null,
    reviewNotes: null,
  };
  const [updated] = await CandidateRegistration.update(payload, {
    where: { ...identity, source: FOUNDING_SOURCE, status: 'archived' },
  });
  let registration;
  if (updated) {
    registration = await CandidateRegistration.findOne({ where: identity });
  } else {
    try {
      registration = await CandidateRegistration.create({ ...identity, ...payload });
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error;
      throw new ServiceError(409, 'You already have a candidate registration in this electoral district.');
    }
  }
  return getRegistrationById(registration.id, userId);
}

async function getRegistrationById(id, viewer = null) {
  const viewerUserId = typeof viewer === 'object' ? viewer?.id : viewer;
  const registration = await CandidateRegistration.findByPk(id, {
    include: [
      { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'type'] },
      {
        model: User,
        as: 'candidate',
        attributes: [
          'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
          'nickname', 'avatar', 'avatarUrl', 'avatarColor', 'photo', 'bio', 'isVerified', 'slug',
          'profileVisibility',
        ],
      },
    ],
  });

  if (!registration) throw new ServiceError(404, 'Candidate registration not found.');
  if (registration.source === FOUNDING_SOURCE && registration.userId !== viewerUserId && viewer?.role !== 'admin') {
    throw new ServiceError(404, 'Candidate registration not found.');
  }
  if (registration.status !== 'approved' && registration.userId !== viewerUserId &&
      !(viewer?.role === 'admin' || (viewer?.role === 'moderator' && await canManage(viewer, registration.locationId)))) {
    throw new ServiceError(404, 'Candidate registration not found.');
  }
  return serializeRegistration(registration);
}

async function listRegistrations({
  page = 1,
  limit = 20,
  locationId,
  positionType,
  electionCycle,
  partyMode,
  search,
  userId,
  status = 'approved',
  source,
  order,
  includeDescendants = true,
  viewer = null,
} = {}) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;
  const where = {};
  const isStaff = ['admin', 'moderator'].includes(viewer?.role);
  if (viewer?.role === 'moderator' && status !== 'approved') {
    const assignments = await UserLocationRole.findAll({
      where: { userId: viewer.id, roleKey: 'moderator' }, attributes: ['locationId'],
    });
    where[Op.and] = [{ locationId: { [Op.in]: await getManageableLocationIdsFromAssignments(assignments) } }];
  }
  const isFoundingQueue = source === FOUNDING_SOURCE && viewer?.role === 'admin';
  where.source = isFoundingQueue ? FOUNDING_SOURCE : null;

  if (!isStaff) {
    where.status = 'approved';
  } else if (status !== 'all') {
    if (!STATUSES.has(status)) throw new ServiceError(400, 'Invalid candidate registration status.');
    where.status = status;
  }

  if (positionType) {
    where.positionType = normalizePositionType(positionType);
  }

  const normalizedElectionCycle = cleanString(electionCycle, 80);
  if (normalizedElectionCycle) {
    where.electionCycle = normalizedElectionCycle;
  }

  if (partyMode === 'independent') {
    where.isIndependent = true;
  } else if (partyMode === 'party') {
    where.isIndependent = false;
    where.partyName = { [Op.ne]: null };
  }

  if (userId) {
    where.userId = parseInt(userId, 10);
  }

  if (locationId) {
    const parsedLocationId = parseInt(locationId, 10);
    if (!Number.isInteger(parsedLocationId)) throw new ServiceError(400, 'Invalid location.');
    where.locationId = includeDescendants === false || includeDescendants === 'false'
      ? parsedLocationId
      : { [Op.in]: await getDescendantLocationIds(parsedLocationId, true) };
  }

  const candidateWhere = isFoundingQueue ? {} : {
    profileVisibility: { [Op.in]: getDiscoverableVisibilities(Boolean(viewer)) },
    claimStatus: null,
  };
  const searchWhere = buildCandidateSearchWhere(search);
  if (searchWhere) {
    Object.assign(candidateWhere, searchWhere);
  }

  const { count, rows } = await CandidateRegistration.findAndCountAll({
    where,
    distinct: true,
    include: [
      { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'type'] },
      {
        model: User,
        as: 'candidate',
        required: true,
        where: candidateWhere,
        attributes: [
          'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
          'nickname', 'avatar', 'avatarUrl', 'avatarColor', 'photo', 'bio', 'isVerified', 'slug',
          'profileVisibility',
        ],
      },
    ],
    limit: limitNum,
    offset,
    order: [['createdAt', isStaff && order === 'asc' ? 'ASC' : 'DESC'], ['id', 'ASC']],
  });

  return {
    registrations: rows.map(serializeRegistration),
    pagination: {
      currentPage: pageNum,
      totalPages: Math.ceil(count / limitNum),
      totalItems: count,
      itemsPerPage: limitNum,
    },
  };
}

async function listMine(userId, query = {}) {
  const pageNum = Math.max(1, parseInt(query.page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;
  const where = { userId };
  if (query.status && query.status !== 'all') {
    if (!STATUSES.has(query.status)) throw new ServiceError(400, 'Invalid candidate registration status.');
    where.status = query.status;
  }

  const { count, rows } = await CandidateRegistration.findAndCountAll({
    where,
    include: [
      { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'type'] },
      {
        model: User,
        as: 'candidate',
        required: true,
        attributes: [
          'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
          'nickname', 'avatar', 'avatarUrl', 'avatarColor', 'photo', 'bio', 'isVerified', 'slug',
        ],
      },
    ],
    limit: limitNum,
    offset,
    order: [['createdAt', 'DESC']],
  });

  return {
    registrations: rows.map(serializeRegistration),
    pagination: {
      currentPage: pageNum,
      totalPages: Math.ceil(count / limitNum),
      totalItems: count,
      itemsPerPage: limitNum,
    },
  };
}

async function updateRegistration(userId, userRole, id, data) {
  const registration = await CandidateRegistration.findByPk(id);
  if (!registration) throw new ServiceError(404, 'Candidate registration not found.');
  const isOwner = registration.userId === userId;
  const isFoundingApplication = registration.source === FOUNDING_SOURCE;
  if (isFoundingApplication && !isOwner && userRole !== 'admin') {
    throw new ServiceError(404, 'Candidate registration not found.');
  }
  const actor = { id: userId, role: userRole };
  const isModerator = !isOwner && ['admin', 'moderator'].includes(userRole)
    && await canManage(actor, registration.locationId);
  if (!isOwner && !isModerator) throw new ServiceError(403, 'You cannot update this candidate registration.');

  const updates = {};
  let targetLocation = null;
  if (data.locationId !== undefined) {
    const locationId = parseInt(data.locationId, 10);
    if (!Number.isInteger(locationId)) throw new ServiceError(400, 'Invalid location.');
    const location = await Location.findByPk(locationId);
    if (!location) throw new ServiceError(404, 'Location not found.');
    if (isModerator && !await canManage(actor, locationId)) throw new ServiceError(403, 'Location outside your scope.');
    updates.locationId = locationId;
    targetLocation = location;
  }
  if (data.positionType !== undefined) updates.positionType = normalizePositionType(data.positionType);
  if (data.positionTitle !== undefined) updates.positionTitle = cleanString(data.positionTitle, 160);
  if (data.electionCycle !== undefined) updates.electionCycle = cleanString(data.electionCycle, 80) || 'current';
  if (data.partyName !== undefined) updates.partyName = cleanString(data.partyName, 160);
  if (data.isIndependent !== undefined) {
    updates.isIndependent = Boolean(data.isIndependent);
    if (updates.isIndependent) updates.partyName = null;
  }
  if (data.slogan !== undefined) updates.slogan = cleanString(data.slogan, 180);
  if (data.platform !== undefined) updates.platform = cleanString(data.platform, 5000);
  if (data.consultationCommitment !== undefined) updates.consultationCommitment = cleanString(data.consultationCommitment, 1500);
  if (data.websiteUrl !== undefined) updates.websiteUrl = validateUrl(data.websiteUrl);
  if (data.contactEmail !== undefined) updates.contactEmail = cleanString(data.contactEmail, 255);
  if (isFoundingApplication && Object.keys(updates).length) {
    throw new ServiceError(400, 'Withdraw and resubmit to change a founding candidate application.');
  }
  if (isModerator && data.status !== undefined) {
    if (!STATUSES.has(data.status)) throw new ServiceError(400, 'Invalid status.');
    updates.status = data.status;
    updates.reviewedByUserId = userId;
    updates.reviewedAt = new Date();
    updates.reviewNotes = cleanString(data.reviewNotes, 3000);
  } else if (isOwner && Object.keys(updates).length > 0 && registration.status !== 'archived') {
    updates.status = 'submitted';
    updates.reviewedByUserId = null;
    updates.reviewedAt = null;
    updates.reviewNotes = null;
  }

  if (isOwner && !isFoundingApplication) {
    const targetLocationId = updates.locationId || registration.locationId;
    if (!targetLocation) {
      targetLocation = await Location.findByPk(targetLocationId);
      if (!targetLocation) throw new ServiceError(404, 'Location not found.');
    }
    const targetPositionType = updates.positionType || registration.positionType;
    validatePositionForLocation(targetPositionType, targetLocation);
  }

  await dbConfig.transaction(async transaction => {
    if (!isFoundingApplication && (isOwner || updates.locationId || updates.status === 'approved')) {
      await assertUserCanRegisterAtLocation(registration.userId, updates.locationId || registration.locationId, transaction);
    }
    await registration.update(updates, { transaction });
  });
  return getRegistrationById(registration.id, { id: userId, role: userRole });
}

async function archiveRegistration(userId, userRole, id) {
  const registration = await CandidateRegistration.findByPk(id);
  if (!registration) throw new ServiceError(404, 'Candidate registration not found.');
  if (registration.source === FOUNDING_SOURCE && registration.userId !== userId && userRole !== 'admin') {
    throw new ServiceError(404, 'Candidate registration not found.');
  }
  if (registration.userId !== userId && (!['admin', 'moderator'].includes(userRole) ||
      !await canManage({ id: userId, role: userRole }, registration.locationId))) {
    throw new ServiceError(403, 'You cannot archive this candidate registration.');
  }
  await registration.update({ status: 'archived' });
  return { archived: true };
}

module.exports = {
  POSITION_TYPES: Array.from(POSITION_TYPES),
  POSITION_TYPES_BY_LOCATION_TYPE,
  createRegistration,
  getRegistrationById,
  listRegistrations,
  listMine,
  updateRegistration,
  archiveRegistration,
};
