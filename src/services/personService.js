'use strict';

const { countryCondition } = require('../utils/directoryCountry');

const crypto = require('crypto');
const { Op } = require('sequelize');
const { recordAdminActivity } = require('./adminActivityService');
const {
  User,
  Location,
  LocationLink,
  Endorsement,
  DreamTeamVote,
  LocationRole,
  GovernmentCurrentHolder,
  GovernmentPositionSuggestion,
  FormationPick,
  Organization,
  UserPoliticalAffiliation,
  Manifest,
  ManifestAcceptance,
} = require('../models');
const dbConfig = require('../config/database');
const { normalizeGreek, sanitizeForLike } = require('../utils/greekNormalize');
const {
  validateExpertiseTagIds,
  DOMAIN_MAP,
} = require('../utils/professionTaxonomy');
const { getDescendantLocationIds } = require('../utils/locationUtils');
const { validateHistory, institutionalRoles, publicRoles } = require('./personDirectory');
const { PROFILE_VISIBILITY, getDiscoverableVisibilities } = require('../utils/profileVisibility');

const CLAIM_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;
const PUBLIC_PERSON_POSITIONS = new Set(['mayor', 'prefect', 'parliamentary']);

function validatePublicPersonPosition(position) {
  if (position === undefined || position === null || position === '') return null;
  if (typeof position !== 'string' || !PUBLIC_PERSON_POSITIONS.has(position)) {
    throw new ServiceError(400, 'Invalid political position.');
  }
  return position;
}

function professionalQueryMatches(profile, query) {
  if (!query) return true;
  const professions = Array.isArray(profile.professions) ? profile.professions : [];
  if (query.domainId || query.professionId || query.specializationId || query.subspecializationId ||
      query.employmentType || query.availableForHire === true || Array.isArray(query.serviceModes)) {
    return professions.some((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      if (query.domainId && entry.domainId !== query.domainId) return false;
      if (query.professionId && entry.professionId !== query.professionId) return false;
      if (query.specializationId && entry.specializationId && entry.specializationId !== query.specializationId) return false;
      if (query.subspecializationId && entry.subspecializationId && entry.subspecializationId !== query.subspecializationId) return false;
      if (query.employmentType && entry.employmentType !== query.employmentType) return false;
      if (query.availableForHire === true && entry.availableForHire !== true) return false;
      if (Array.isArray(query.serviceModes) && query.serviceModes.length > 0) {
        const entryModes = Array.isArray(entry.serviceModes) ? entry.serviceModes : [];
        if (!query.serviceModes.some((mode) => entryModes.includes(mode))) return false;
      }
      return true;
    });
  }
  return true;
}

class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = 'ServiceError';
  }
}

// ─── Slug utilities ──────────────────────────────────────────────────────────

function generateSlug(firstNameEn, lastNameEn) {
  const fullName = `${firstNameEn} ${lastNameEn}`;
  return fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

async function ensureUniqueSlug(base) {
  const existing = await User.findOne({ where: { slug: base } });
  if (!existing) return base;

  let counter = 2;
  while (true) {
    const nextSlug = `${base}-${counter}`;
    const conflict = await User.findOne({ where: { slug: nextSlug } });
    if (!conflict) return nextSlug;
    counter++;
  }
}

// ─── Attribute helpers ───────────────────────────────────────────────────────

const PERSON_FIELDS = [
  'id', 'slug', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
  'nickname', 'avatar', 'avatarUrl', 'avatarColor', 'photo', 'bio', 'contactEmail', 'socialLinks',
  'personHistory', 'politicalPositions', 'position', 'manifesto', 'countryCode', 'constituencyId',
  'source', 'claimStatus', 'isVerified', 'professions', 'expertiseArea', 'politicalAffiliationStatus',
  'politicalAffiliationOtherText', 'createdAt', 'updatedAt', 'homeLocationId',
];

function personVisibility(viewer) {
  return { [Op.or]: [
    { profileVisibility: getDiscoverableVisibilities(Boolean(viewer)) },
    { profileVisibility: 'registered', username: null, claimStatus: ['unclaimed', 'pending'] },
  ] };
}

const PROFILE_INCLUDE = [
  { model: Location, as: 'homeLocation', attributes: ['id', 'name', 'slug', 'type', 'parent_id'] },
  { model: Location, as: 'constituency', attributes: ['id', 'name', 'slug', 'type', 'parent_id'] },
  {
    model: User,
    as: 'claimedBy',
    attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar'],
    required: false
  },
  {
    model: User,
    as: 'createdByModerator',
    attributes: ['id', 'username'],
    required: false
  },
  {
    model: UserPoliticalAffiliation,
    as: 'politicalAffiliations',
    attributes: ['id', 'organizationId', 'endorsementLevel'],
    include: [
      {
        model: Organization,
        as: 'organization',
        attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified', 'politicalPosition'],
      },
    ],
  },
];

function buildProfileInclude({ roleKey, officialOnly, manifestSlug, hasManifestAcceptance } = {}) {
  const include = PROFILE_INCLUDE.map((entry) => ({ ...entry }));

  const roleWhere = { isActive: true };
  if (roleKey && typeof roleKey === 'string' && roleKey.trim()) {
    roleWhere.roleKey = roleKey.trim();
  }

  include.push({
    model: LocationRole,
    as: 'locationRoles',
    required: Boolean(officialOnly || roleKey),
    where: roleWhere,
    attributes: ['id', 'locationId', 'roleKey', 'sortOrder', 'isActive'],
    include: [
      {
        model: Location,
        as: 'location',
        attributes: ['id', 'name', 'slug', 'type', 'parent_id'],
      },
    ],
  });

  const manifestInclude = {
    model: Manifest,
    as: 'manifest',
    attributes: ['id', 'slug', 'title', 'articleUrl'],
    where: { isActive: true },
    required: false,
  };

  include.push({
    model: ManifestAcceptance,
    as: 'manifestAcceptances',
    required: Boolean(hasManifestAcceptance || manifestSlug),
    attributes: ['id', 'manifestId', 'acceptedAt'],
    include: [manifestInclude],
  });

  return include;
}

const SAFE_USER_ATTRS = [
  'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
  'nickname', 'avatar', 'email', 'role', 'claimStatus', 'slug'
];

// ─── Expertise area validation helper ────────────────────────────────────────

function validateExpertiseArea(expertiseArea) {
  if (expertiseArea === undefined || expertiseArea === null) return null;
  if (!Array.isArray(expertiseArea)) throw new ServiceError(400, 'Expertise area must be an array.');
  try {
    const validated = validateExpertiseTagIds(expertiseArea);
    return validated.length > 0 ? validated : null;
  } catch (err) {
    throw new ServiceError(400, err.message);
  }
}

// ─── Party organization helpers ───────────────────────────────────────────────

async function findPartyOrganization(slug) {
  if (slug === undefined || slug === null || slug === '') return null;
  if (typeof slug !== 'string' || slug.length > 100) {
    throw new ServiceError(400, 'Invalid political party.');
  }
  const organization = await Organization.findOne({
    where: { slug, type: 'party' },
    attributes: ['id'],
  });
  if (!organization) throw new ServiceError(400, 'Invalid political party.');
  return organization;
}

async function setPartyOrganization(userId, slug) {
  const organization = await findPartyOrganization(slug);
  await UserPoliticalAffiliation.destroy({ where: { userId } });
  if (organization) {
    await UserPoliticalAffiliation.create({
      userId,
      organizationId: organization.id,
      endorsementLevel: 'active',
    });
  }
}

// ─── Where clause for name search ────────────────────────────────────────────

function buildNameSearchWhere(search) {
  const isPostgres = dbConfig.getDialect() === 'postgres';
  const likeOp = isPostgres ? Op.iLike : Op.like;
  const sanitizedRaw = sanitizeForLike(search);
  const sanitizedNorm = sanitizeForLike(normalizeGreek(search));
  const conditions = [
    { firstNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
    { lastNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
    { firstNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
    { lastNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
    { nickname: { [likeOp]: `%${sanitizedRaw}%` } },
  ];
  if (sanitizedNorm !== sanitizedRaw) {
    conditions.push(
      { firstNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
      { lastNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
      { firstNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
      { lastNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
      { nickname: { [likeOp]: `%${sanitizedNorm}%` } }
    );
  }
  return { [Op.or]: conditions };
}

// ─── Public read ─────────────────────────────────────────────────────────────

async function getPersons({
  viewer,
  countryCode,
  page = 1,
  limit = 12,
  constituencyId,
  position,
  search,
  claimStatus,
  source,
  expertiseArea,
  locationId,
  domainId,
  professionId,
  specializationId,
  subspecializationId,
  employmentType,
  serviceMode,
  serviceModes,
  availableForHire,
  independentOnly,
  officialOnly,
  roleKey,
  manifestSlug,
  hasManifestAcceptance,
} = {}) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 12));
  const offset = (pageNum - 1) * limitNum;

  // Only public person profiles (claimStatus IS NOT NULL)
  const where = { claimStatus: { [Op.ne]: null }, ...personVisibility(viewer) };
  const country = await countryCondition(countryCode);
  if (country) where[Op.and] = [country];
  if (position && PUBLIC_PERSON_POSITIONS.has(String(position))) {
    if (position === 'parliamentary') {
      const isPostgres = dbConfig.getDialect() === 'postgres';
      const likeOp = isPostgres ? Op.iLike : Op.like;
      where[Op.and] = [
        ...(where[Op.and] || []),
        {
          [Op.or]: [
            { position: 'parliamentary' },
            { politicalPositions: { [likeOp]: '%parliament%' } },
            { politicalPositions: { [likeOp]: '%βουλευ%' } },
            { politicalPositions: { [likeOp]: '%Βουλευ%' } },
            { politicalPositions: { [likeOp]: '%ΒΟΥΛΕΥ%' } },
          ],
        },
      ];
    } else {
      where.position = String(position);
    }
  }
  if (independentOnly === true || independentOnly === 'true' || independentOnly === '1') {
    where.politicalAffiliationStatus = 'unaffiliated';
  }
  if (constituencyId) where.constituencyId = parseInt(constituencyId, 10);
  if (locationId) {
    const parsedLocationId = parseInt(locationId, 10);
    if (!isNaN(parsedLocationId)) {
      const locationIds = await getDescendantLocationIds(parsedLocationId, true);
      where.homeLocationId = { [Op.in]: locationIds };
    }
  }
  if (claimStatus && claimStatus !== 'all') where.claimStatus = claimStatus;
  if (['moderator', 'application', 'self'].includes(source)) where.source = source;
  if (typeof search === 'string' && search.trim()) {
    // Keep unusually long queries as a single phrase to bound the number of LIKE clauses.
    const words = search.trim().split(/\s+/);
    const terms = words.length > 12 ? [search.trim()] : words;
    where[Op.and] = [...(where[Op.and] || []), ...terms.map(buildNameSearchWhere)];
  }
  if (expertiseArea && typeof expertiseArea === 'string') {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    where.expertiseArea = { [likeOp]: `%${expertiseArea.replace(/[%_\\]/g, '\\$&')}%` };
  }
  if (domainId && typeof domainId === 'string' && DOMAIN_MAP.has(domainId)) {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    // domainId is validated against DOMAIN_MAP (known whitelist); sanitizeForLike adds extra defence
    const safeDomainId = sanitizeForLike(domainId);
    where.professions = { [likeOp]: `%"domainId":"${safeDomainId}"%` };
  }

  const serviceModeValues = [
    ...(Array.isArray(serviceModes) ? serviceModes : serviceModes ? [serviceModes] : []),
    ...(Array.isArray(serviceMode) ? serviceMode : serviceMode ? [serviceMode] : []),
  ].filter((mode) => typeof mode === 'string');
  const professionalQuery = {
    domainId: typeof domainId === 'string' && DOMAIN_MAP.has(domainId) ? domainId : undefined,
    professionId: typeof professionId === 'string' ? professionId : undefined,
    specializationId: typeof specializationId === 'string' ? specializationId : undefined,
    subspecializationId: typeof subspecializationId === 'string' ? subspecializationId : undefined,
    employmentType: typeof employmentType === 'string' ? employmentType : undefined,
    serviceModes: serviceModeValues,
    availableForHire: ['true', '1', 'yes'].includes(String(availableForHire || '').toLowerCase()),
  };
  const hasProfessionalFilter = Boolean(
    professionalQuery.domainId ||
    professionalQuery.professionId ||
    professionalQuery.specializationId ||
    professionalQuery.subspecializationId ||
    professionalQuery.employmentType ||
    professionalQuery.availableForHire ||
    professionalQuery.serviceModes.length > 0,
  );

  const includeFilters = {
    officialOnly: officialOnly === true || officialOnly === 'true' || officialOnly === '1',
    roleKey,
    hasManifestAcceptance: hasManifestAcceptance === true || hasManifestAcceptance === 'true' || hasManifestAcceptance === '1',
    manifestSlug,
  };

  if (manifestSlug && typeof manifestSlug === 'string') {
    const manifest = await Manifest.findOne({
      where: { slug: manifestSlug, isActive: true },
      attributes: ['id'],
    });
    if (!manifest) {
      return {
        profiles: [],
        pagination: {
          currentPage: pageNum,
          totalPages: 0,
          totalItems: 0,
          itemsPerPage: limitNum,
        },
      };
    }
    includeFilters.hasManifestAcceptance = true;
    includeFilters.manifestId = manifest.id;
  } else if (includeFilters.hasManifestAcceptance) {
    const activeManifests = await Manifest.findAll({
      where: { isActive: true },
      attributes: ['id'],
    });
    includeFilters.manifestIds = activeManifests.map((manifest) => manifest.id);
    if (includeFilters.manifestIds.length === 0) {
      return {
        profiles: [],
        pagination: {
          currentPage: pageNum,
          totalPages: 0,
          totalItems: 0,
          itemsPerPage: limitNum,
        },
      };
    }
  }

  const include = buildProfileInclude(includeFilters);
  const manifestAcceptanceInclude = include.find((item) => item.as === 'manifestAcceptances');
  if (includeFilters.manifestId && manifestAcceptanceInclude) {
    manifestAcceptanceInclude.where = { manifestId: includeFilters.manifestId };
  } else if (includeFilters.manifestIds && manifestAcceptanceInclude) {
    manifestAcceptanceInclude.where = { manifestId: { [Op.in]: includeFilters.manifestIds } };
  }

  if (hasProfessionalFilter) {
    const allRows = await User.findAll({
      attributes: PERSON_FIELDS,
      where,
      include,
      distinct: true,
      order: [['createdAt', 'DESC']]
    });
    const filteredRows = allRows.filter((row) => professionalQueryMatches(row.toJSON(), professionalQuery));
    const count = filteredRows.length;
    return {
      profiles: filteredRows.slice(offset, offset + limitNum),
      pagination: {
        currentPage: pageNum,
        totalPages: Math.ceil(count / limitNum),
        totalItems: count,
        itemsPerPage: limitNum
      }
    };
  }

  const { count, rows } = await User.findAndCountAll({
    attributes: PERSON_FIELDS,
    where,
    include,
    distinct: true,
    limit: limitNum,
    offset,
    order: [['createdAt', 'DESC']]
  });

  return {
    profiles: rows,
    pagination: {
      currentPage: pageNum,
      totalPages: Math.ceil(count / limitNum),
      totalItems: count,
      itemsPerPage: limitNum
    }
  };
}

async function getPersonBySlug(slug, viewer) {
  const profile = await User.findOne({
    attributes: PERSON_FIELDS,
    where: { slug, claimStatus: { [Op.ne]: null }, ...personVisibility(viewer) },
    include: buildProfileInclude()
  });
  if (!profile) throw new ServiceError(404, 'Person profile not found.');
  const assignments = await institutionalRoles([profile.id]);
  profile.setDataValue('publicRoles', publicRoles(profile, assignments.get(profile.id)));
  return profile;
}

async function getPersonById(id) {
  const profile = await User.findByPk(id, {
    attributes: PERSON_FIELDS,
    include: buildProfileInclude()
  });
  if (!profile || profile.claimStatus === null) throw new ServiceError(404, 'Person profile not found.');
  return profile;
}

// ─── Moderator creates unclaimed profile ─────────────────────────────────────

async function createProfile(moderatorUserId, moderatorRole, data) {
  if (!['admin', 'moderator'].includes(moderatorRole)) {
    throw new ServiceError(403, 'Only admins and moderators can create person profiles.');
  }

  const {
    firstNameNative, lastNameNative, firstNameEn, lastNameEn, nickname,
    locationId, constituencyId, bio, photo, contactEmail, socialLinks,
    politicalPositions, position, manifesto, expertiseArea, partyOrganizationSlug, nationality, countryCode
  } = data;

  if (!firstNameEn || !firstNameEn.trim()) throw new ServiceError(400, 'English first name is required.');
  if (!lastNameEn || !lastNameEn.trim()) throw new ServiceError(400, 'English last name is required.');

  const validatedExpertiseArea = validateExpertiseArea(expertiseArea);
  const partyOrganization = await findPartyOrganization(partyOrganizationSlug);
  const validatedPosition = validatePublicPersonPosition(position);

  const base = generateSlug(firstNameEn.trim(), lastNameEn.trim());
  const slug = await ensureUniqueSlug(base);

  const profile = await User.create({
    username: null,
    email: null,
    password: null,
    role: 'viewer',
    profileVisibility: PROFILE_VISIBILITY.PUBLIC,
    claimStatus: 'unclaimed',
    createdByUserId: moderatorUserId,
    claimedByUserId: null,
    slug,
    firstNameNative: firstNameNative ? firstNameNative.trim() : null,
    lastNameNative: lastNameNative ? lastNameNative.trim() : null,
    firstNameEn: firstNameEn.trim(),
    lastNameEn: lastNameEn.trim(),
    nickname: nickname ? nickname.trim() : null,
    homeLocationId: locationId || null,
    constituencyId: constituencyId || null,
    bio: bio || null,
    photo: photo || null,
    contactEmail: contactEmail || null,
    socialLinks: socialLinks || null,
    politicalPositions: politicalPositions || null,
    position: validatedPosition,
    personHistory: validateHistory(data.personHistory),
    manifesto: manifesto || null,
    expertiseArea: validatedExpertiseArea,
    nationality: nationality || null,
    countryCode: countryCode ? countryCode.toUpperCase() : null,
    source: 'moderator'
  });

  if (partyOrganization) {
    await UserPoliticalAffiliation.create({
      userId: profile.id,
      organizationId: partyOrganization.id,
      endorsementLevel: 'active',
    });
  }

  if (locationId) {
    const [link, created] = await LocationLink.findOrCreate({
      where: { entity_type: 'user', entity_id: profile.id },
      defaults: { location_id: locationId }
    });
    if (!created && link.location_id !== locationId) {
      link.location_id = locationId;
      await link.save();
    }
  }

  return profile;
}

// ─── Claim flow ───────────────────────────────────────────────────────────────

async function submitClaim(userId, profileId, supportingStatement) {
  if (!supportingStatement || !supportingStatement.trim()) {
    throw new ServiceError(400, 'Supporting statement is required.');
  }

  const profile = await User.findByPk(profileId);
  if (!profile || profile.claimStatus === null) throw new ServiceError(404, 'Person profile not found.');
  if (profile.claimStatus === 'claimed') throw new ServiceError(400, 'This profile has already been claimed.');
  if (profile.claimStatus === 'pending') throw new ServiceError(409, 'A claim is already pending for this profile.');

  const claimToken = crypto.randomBytes(32).toString('hex');
  const claimTokenExpiresAt = new Date(Date.now() + CLAIM_TOKEN_EXPIRY_MS);

  await profile.update({
    claimStatus: 'pending',
    claimedByUserId: userId,
    claimRequestedAt: new Date(),
    claimToken,
    claimTokenExpiresAt
  });

  return profile;
}

async function approveClaim(moderatorUserId, moderatorRole, profileId) {
  if (!['admin', 'moderator'].includes(moderatorRole)) {
    throw new ServiceError(403, 'Only admins and moderators can approve claims.');
  }

  // profileId is the unclaimed User row
  const unclaimedProfile = await User.findByPk(profileId);
  if (!unclaimedProfile || unclaimedProfile.claimStatus === null) {
    throw new ServiceError(404, 'Person profile not found.');
  }
  if (unclaimedProfile.claimStatus !== 'pending') {
    throw new ServiceError(400, 'No pending claim for this profile.');
  }

  const claimingUserId = unclaimedProfile.claimedByUserId;
  const claimingUser = claimingUserId ? await User.findByPk(claimingUserId) : null;

  // Transfer all FK references from unclaimed profile → real claiming user
  if (claimingUser && claimingUser.claimStatus === null) {
    // Transfer endorsements received by the unclaimed profile
    const [profileEndorsements, existingClaimingEndorsements] = await Promise.all([
      Endorsement.findAll({ where: { endorsedId: profileId } }),
      Endorsement.findAll({ where: { endorsedId: claimingUserId } })
    ]);
    const existingKey = new Set(
      existingClaimingEndorsements.map((e) => `${e.endorserId}:${e.topic}`)
    );
    const toDestroy = [];
    const toUpdate = [];
    for (const endorsement of profileEndorsements) {
      const key = `${endorsement.endorserId}:${endorsement.topic}`;
      if (existingKey.has(key)) {
        toDestroy.push(endorsement.id);
      } else {
        toUpdate.push(endorsement.id);
      }
    }
    if (toDestroy.length > 0) {
      await Endorsement.destroy({ where: { id: { [Op.in]: toDestroy } } });
    }
    if (toUpdate.length > 0) {
      await Endorsement.update({ endorsedId: claimingUserId }, { where: { id: { [Op.in]: toUpdate } } });
    }

    // Transfer dream-team votes
    await DreamTeamVote.update(
      { candidateUserId: claimingUserId },
      { where: { candidateUserId: profileId } }
    );

    // Transfer location roles
    await LocationRole.update(
      { userId: claimingUserId },
      { where: { userId: profileId } }
    );

    // Transfer government holders
    await GovernmentCurrentHolder.update(
      { userId: claimingUserId },
      { where: { userId: profileId } }
    );

    // Transfer government suggestions
    await GovernmentPositionSuggestion.update(
      { userId: claimingUserId },
      { where: { userId: profileId } }
    );

    // Transfer formation picks
    await FormationPick.update(
      { candidateUserId: claimingUserId },
      { where: { candidateUserId: profileId } }
    );

    // Sync name fields to claiming user if not already set
    // Claiming a profile must not make a hidden account discoverable.
    const nameUpdates = {};
    if (!claimingUser.firstNameNative && unclaimedProfile.firstNameNative) nameUpdates.firstNameNative = unclaimedProfile.firstNameNative;
    if (!claimingUser.lastNameNative && unclaimedProfile.lastNameNative) nameUpdates.lastNameNative = unclaimedProfile.lastNameNative;
    if (!claimingUser.firstNameEn && unclaimedProfile.firstNameEn) nameUpdates.firstNameEn = unclaimedProfile.firstNameEn;
    if (!claimingUser.lastNameEn && unclaimedProfile.lastNameEn) nameUpdates.lastNameEn = unclaimedProfile.lastNameEn;
    if (!claimingUser.nickname && unclaimedProfile.nickname) nameUpdates.nickname = unclaimedProfile.nickname;
    if (unclaimedProfile.personHistory?.length) {
      nameUpdates.personHistory = [...(claimingUser.personHistory || []), ...unclaimedProfile.personHistory];
    }
    await claimingUser.update(nameUpdates);

    // Delete the unclaimed User row (all its FKs have been transferred)
    await unclaimedProfile.destroy();
  } else {
    // No valid claiming user found — just mark as claimed
    await unclaimedProfile.update({
      claimStatus: 'claimed',
      claimVerifiedAt: new Date(),
      claimVerifiedByUserId: moderatorUserId,
      claimToken: null,
      claimTokenExpiresAt: null
    });
  }

  return claimingUser || unclaimedProfile;
}

async function rejectClaim(moderatorUserId, moderatorRole, profileId, _reason) {
  if (!['admin', 'moderator'].includes(moderatorRole)) {
    throw new ServiceError(403, 'Only admins and moderators can reject claims.');
  }

  const profile = await User.findByPk(profileId);
  if (!profile || profile.claimStatus === null) throw new ServiceError(404, 'Person profile not found.');
  if (profile.claimStatus !== 'pending') throw new ServiceError(400, 'No pending claim for this profile.');

  await profile.update({
    claimStatus: 'unclaimed',
    claimedByUserId: null,
    claimRequestedAt: null,
    claimToken: null,
    claimTokenExpiresAt: null
  });

  return profile;
}

// ─── Update / Delete ──────────────────────────────────────────────────────────

async function updateProfile(requestingUserId, requestingRole, profileId, data) {
  const profile = await User.findByPk(profileId);
  if (!profile || profile.claimStatus === null) throw new ServiceError(404, 'Person profile not found.');

  const isOwner = profile.claimedByUserId === requestingUserId;
  const isModerator = ['admin', 'moderator'].includes(requestingRole);

  if (!isOwner && !isModerator) {
    throw new ServiceError(403, 'You do not have permission to update this profile.');
  }

  const allowedFields = [
    'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname',
    'homeLocationId', 'bio', 'photo', 'contactEmail', 'socialLinks',
    'politicalPositions', 'manifesto', 'nationality'
  ];
  if (isModerator) {
    allowedFields.push('constituencyId', 'claimStatus', 'slug', 'countryCode');
  }

  const updates = {};
  allowedFields.forEach((field) => {
    if (data[field] !== undefined) updates[field] = data[field];
  });
  if (isModerator && data.position !== undefined) {
    updates.position = validatePublicPersonPosition(data.position);
  }
  if (isModerator && data.personHistory !== undefined) {
    updates.personHistory = validateHistory(data.personHistory);
  }
  // Support 'locationId' as alias for 'homeLocationId'
  if (data.locationId !== undefined) updates.homeLocationId = data.locationId;

  if (data.expertiseArea !== undefined) {
    updates.expertiseArea = validateExpertiseArea(data.expertiseArea);
  }

  const previousHomeLocationId = profile.homeLocationId;
  await profile.update(updates);

  if (isModerator && Object.prototype.hasOwnProperty.call(data, 'partyOrganizationSlug')) {
    await setPartyOrganization(profile.id, data.partyOrganizationSlug);
  }

  if (data.homeLocationId !== undefined || data.locationId !== undefined) {
    const newLocationId = profile.homeLocationId;

    if (newLocationId === null) {
      if (previousHomeLocationId !== null) {
        await LocationLink.destroy({
          where: {
            entity_type: 'user',
            entity_id: profileId,
            location_id: previousHomeLocationId
          }
        });
      }
    } else {
      const [link, created] = await LocationLink.findOrCreate({
        where: { entity_type: 'user', entity_id: profileId },
        defaults: { location_id: newLocationId }
      });
      if (!created && link.location_id !== newLocationId) {
        link.location_id = newLocationId;
        await link.save();
      }
    }
  }

  return profile;
}

async function deleteProfile(requestingUserId, requestingRole, profileId, actorUsername) {
  if (!['admin', 'moderator'].includes(requestingRole)) {
    throw new ServiceError(403, 'Only admins and moderators can delete person profiles.');
  }

  await dbConfig.transaction(async transaction => {
    const profile = await User.findByPk(profileId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!profile || profile.claimStatus === null) throw new ServiceError(404, 'Person profile not found.');
    if (requestingRole === 'moderator' && profile.claimStatus !== 'unclaimed') {
      throw new ServiceError(403, 'Moderators can only delete unclaimed profiles.');
    }
    await profile.destroy({ transaction });
    await recordAdminActivity({ id: requestingUserId, username: actorUsername }, 'profile_removed', profile.id, {}, transaction);
  });
  return { deleted: true };
}

// ─── Moderator Review ────────────────────────────────────────────────────────

async function getPendingClaims(moderatorUserId, moderatorRole, { page = 1, limit = 20 } = {}) {
  if (!['admin', 'moderator'].includes(moderatorRole)) {
    throw new ServiceError(403, 'Only admins and moderators can view pending claims.');
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;

  const { count, rows } = await User.findAndCountAll({
    where: { claimStatus: 'pending' },
    include: [
      { model: User, as: 'claimedBy', attributes: SAFE_USER_ATTRS, required: false },
      { model: Location, as: 'constituency', attributes: ['id', 'name', 'slug'] }
    ],
    limit: limitNum,
    offset,
    order: [['claimRequestedAt', 'ASC']]
  });

  return {
    profiles: rows,
    pagination: {
      currentPage: pageNum,
      totalPages: Math.ceil(count / limitNum),
      totalItems: count,
      itemsPerPage: limitNum
    }
  };
}

// ─── Search ───────────────────────────────────────────────────────────────────

async function searchPersons(search, limit = 8, visibilityFilter = {}, countryCode) {
  if (!search || !search.trim()) return [];

  const where = {
    claimStatus: { [Op.ne]: null },
    ...personVisibility(null),
    ...visibilityFilter,
    [Op.and]: search.trim().split(/\s+/).map(buildNameSearchWhere)
  };

  const country = await countryCondition(countryCode);
  if (country) where[Op.and].push(country);

  const users = await User.findAll({
    where,
    attributes: ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'photo', 'avatar', 'claimStatus'],
    limit: Math.min(50, limit),
    order: [['firstNameNative', 'ASC']]
  });

  return users;
}

async function unifiedSearch(search, limit = 8, nationality = null, viewer = null, countryCode) {
  const country = await countryCondition(countryCode);
  const lim = Math.min(50, parseInt(limit, 10) || 8);

  // Validate and normalize nationality filter (must be a 2-letter ISO code)
  const nationalityFilter = nationality && /^[A-Za-z]{2}$/.test(nationality)
    ? nationality.toUpperCase()
    : null;

  // 1. Search real users (claimStatus IS NULL)
  let realUsers = [];
  const realUserBaseWhere = {
    claimStatus: null,
    profileVisibility: { [Op.in]: getDiscoverableVisibilities(!!viewer) },
  };
  if (country) realUserBaseWhere[Op.and] = [country];
  if (nationalityFilter) realUserBaseWhere.nationality = nationalityFilter;

  if (search && search.trim()) {
    const nameWhere = buildNameSearchWhere(search);
    realUsers = await User.findAll({
      where: { ...realUserBaseWhere, ...nameWhere },
      attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'avatar', 'avatarColor', 'isVerified', 'claimStatus'],
      limit: lim
    });
  } else {
    realUsers = await User.findAll({
      where: realUserBaseWhere,
      attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'avatar', 'avatarColor', 'isVerified', 'claimStatus'],
      limit: lim,
      order: [['createdAt', 'DESC']]
    });
  }

  // 2. Search person profiles (claimStatus IS NOT NULL)
  let persons = [];
  const personBaseWhere = { claimStatus: { [Op.ne]: null }, ...personVisibility(viewer) };
  if (country) personBaseWhere[Op.and] = [country];
  if (nationalityFilter) personBaseWhere.nationality = nationalityFilter;

  if (search && search.trim()) {
    const nameWhere = buildNameSearchWhere(search);
    persons = await User.findAll({
      where: { [Op.and]: [personBaseWhere, nameWhere] },
      attributes: ['id', 'slug', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'photo', 'avatar', 'claimStatus', 'claimedByUserId'],
      limit: lim
    });
  } else if (nationalityFilter) {
    // When no search term but nationality filter is set, return top unclaimed persons
    persons = await User.findAll({
      where: personBaseWhere,
      attributes: ['id', 'slug', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'photo', 'avatar', 'claimStatus', 'claimedByUserId'],
      limit: lim,
      order: [['createdAt', 'DESC']]
    });
  }

  // 3. Merge: if a person profile has claimedByUserId matching a real user in results,
  //    show only the profile (use profile photo) and remove the real user from results.
  const claimedByUserIds = new Set(
    persons.filter((p) => p.claimedByUserId).map((p) => p.claimedByUserId)
  );
  const filteredRealUsers = realUsers.filter((u) => !claimedByUserIds.has(u.id));

  const personResults = persons.map((p) => ({
    ...p.toJSON(),
    entityType: 'person',
    displayPhoto: p.photo || p.avatar || null
  }));

  const userResults = filteredRealUsers.map((u) => ({
    ...u.toJSON(),
    entityType: 'user',
    displayPhoto: u.avatar || null
  }));

  return [...personResults, ...userResults];
}

module.exports = {
  PERSON_FIELDS,
  getPersons,
  getPersonBySlug,
  getPersonById,
  createProfile,
  submitClaim,
  approveClaim,
  rejectClaim,
  updateProfile,
  deleteProfile,
  getPendingClaims,
  searchPersons,
  buildNameSearchWhere,
  unifiedSearch,
  // Export for testing
  generateSlug
};
