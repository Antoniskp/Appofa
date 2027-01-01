const { Op } = require('sequelize');
const { anonymizeAccount } = require('../utils/anonymizeAccount');
const { recordAdminActivity } = require('./adminActivityService');
const { notifyRegistrationArea } = require('./notificationService');
const districtSlugs = require('../../config/map-data/electoral-district-location-slugs.json');
const { User, Location, LocationLink, Article, Poll, PollOption, PollVote, Follow, sequelize, UserLocationRole, UserPoliticalAffiliation, Organization } = require('../models');
const {
  normalizeRequiredText,
  normalizeOptionalText,
  normalizeInteger,
  normalizePublicHttpUrl
} = require('../utils/validators');
const { validateModeratorAssignment } = require('./locationManagementPermissions');
const { getDescendantLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const dbConfig = require('../config/database');
const { normalizeGreek, sanitizeForLike } = require('../utils/greekNormalize');
const {
  validateProfessionalIdentity,
  validateExpertiseTagIds,
  scoreSpecialistMatch,
} = require('../utils/professionTaxonomy');
const {
  PROFILE_VISIBILITY,
  VALID_PROFILE_VISIBILITY,
  isValidProfileVisibility,
  getDiscoverableVisibilities,
  canViewProfile,
} = require('../utils/profileVisibility');

const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 50;
const NAME_MAX_LENGTH = 100;
const MOBILE_TEL_MAX_LENGTH = 30;
const BIO_MAX_LENGTH = 280;
const VALID_HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?$/;
const ALLOWED_SOCIAL_KEYS = new Set(['website', 'x', 'twitter', 'instagram', 'facebook', 'linkedin', 'github', 'youtube', 'tiktok']);
const VALID_POLITICAL_AFFILIATION_STATUSES = new Set(['party', 'unaffiliated', 'prefer_not_to_say', 'other']);
const POLITICAL_AFFILIATION_OTHER_MAX_LENGTH = 120;
const MAX_PROFESSIONS = 5;
const MAX_INTERESTS = 10;
const MAX_EXPERTISE_AREAS = 5;
const DAYS_PER_YEAR = 365.25;

function professionalQueryMatches(profile, query) {
  if (!query) return true;
  const professions = Array.isArray(profile.professions) ? profile.professions : [];

  if (query.domainId || query.professionId || query.specializationId || query.subspecializationId ||
      query.employmentType || query.availableForHire === true || Array.isArray(query.serviceModes)) {
    const matchedProfession = professions.some((entry) => {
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
    if (!matchedProfession) return false;
  }

  if (Array.isArray(query.expertiseTags) && query.expertiseTags.length > 0) {
    const expertiseTags = Array.isArray(profile.expertiseArea) ? profile.expertiseArea : [];
    if (!query.expertiseTags.some((tag) => expertiseTags.includes(tag))) return false;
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

function emptyRoleCounts() {
  return Object.fromEntries(User.getAttributes().role.values.map(role => [role, 0]));
}

async function buildUserStats(where = { claimStatus: null }) {
  const totalUsers = await User.count({ where });
  const counts = await User.findAll({
    attributes: [
      'role',
      [sequelize.fn('COUNT', sequelize.col('role')), 'count']
    ],
    group: ['role'],
    where
  });
  const byRole = emptyRoleCounts();
  counts.forEach((item) => {
    const role = item.get('role');
    if (byRole[role] !== undefined) {
      byRole[role] = parseInt(item.get('count'), 10);
    }
  });

  return { total: totalUsers, byRole };
}

function buildUserStatsFromList(users = []) {
  const byRole = emptyRoleCounts();
  users.forEach((user) => {
    if (byRole[user.role] !== undefined) {
      byRole[user.role] += 1;
    }
  });
  return { total: users.length, byRole };
}

/**
 * Get all location IDs that a moderator is allowed to manage.
 * This is the union of all their assigned locations plus their descendants.
 * @param {number} moderatorUserId
 * @returns {Promise<number[]>}
 */
async function getModeratorScopeLocationIds(moderatorUserId) {
  const assignments = await UserLocationRole.findAll({
    where: { userId: moderatorUserId, roleKey: 'moderator' },
    attributes: ['locationId'],
  });
  return getManageableLocationIdsFromAssignments(assignments);
}

async function getUserStatsForModeratorScope(moderatorUserId) {
  const manageableLocationIds = await getModeratorScopeLocationIds(moderatorUserId);
  if (manageableLocationIds.length === 0) {
    return buildUserStatsFromList();
  }

  const users = await User.findAll({
    where: { homeLocationId: { [Op.in]: manageableLocationIds }, claimStatus: null },
    attributes: ['id', 'role']
  });

  return buildUserStatsFromList(users);
}

const profileFields = [
  'id', 'username', 'email', 'role', 'emailVerified', 'preferredLocale', 'firstNameNative', 'lastNameNative',
  'firstNameEn', 'lastNameEn', 'nickname', 'avatar', 'avatarUrl', 'avatarUpdatedAt', 'avatarColor',
  'githubId', 'githubAvatar', 'googleId', 'googleAvatar', 'homeLocationId', 'electoralDistrictSlug',
  'profileVisibility', 'profileCommentsEnabled', 'profileCommentsLocked', 'mobileTel', 'bio', 'socialLinks',
  'dateOfBirth', 'professions', 'interests', 'expertiseArea', 'politicalAffiliationStatus',
  'politicalAffiliationOtherText', 'twitchChannel', 'parliamentaryPublisherName', 'isVerified',
  'pollVotingBlocked', 'verifiedAt', 'displayBadgeSlug', 'displayBadgeTier', 'notificationPreferences',
  'nationality', 'isDiaspora', 'residenceCountryCode', 'slug', 'photo', 'contactEmail', 'personHistory',
  'politicalPositions', 'position', 'manifesto', 'countryCode', 'constituencyId', 'source', 'claimStatus',
  'onboardingGoal', 'onboardingSecondaryGoals', 'onboardingDismissed', 'onboardingCompletedAt',
  'createdAt', 'updatedAt', 'fullNameNative', 'fullNameEn', 'displayName',
];

// Only private account responses receive the current voting municipality.
// A pending transfer or an ambiguous district mapping never changes electoral rights.
async function votingProfile(user) {
  const { MunicipalDeclaration, MunicipalityDistrictMap } = require('../models');
  const current = await MunicipalDeclaration.findOne({
    where: { userId: user.id, kind: 'voter', slot: 'current' }, attributes: ['locationId', 'status'],
  });
  if (!current) return { votingLocationId: null, candidateLocations: [], electoralDistrictSlug: user.electoralDistrictSlug };
  const maps = await MunicipalityDistrictMap.findAll({
    where: { municipalityId: current.locationId }, limit: 2,
    include: [{ association: 'electoralDistrict', attributes: ['slug'] }],
  });
  const candidateLocations = [];
  if (current.status === 'confirmed') {
    const ids = await require('../utils/locationUtils').getAncestorLocationIds(current.locationId, true);
    if (maps.length === 1) ids.push(maps[0].electoralDistrictId);
    const locations = await Location.findAll({ where: { id: ids }, attributes: ['id', 'type', 'name_local', 'name'] });
    candidateLocations.push(...locations.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
  }
  return { votingLocationId: current.locationId, candidateLocations, electoralDistrictSlug: maps.length === 1 ? maps[0].electoralDistrict?.slug ?? null : null };
}

async function getUserProfile(userId) {
  const user = await User.findByPk(userId, {
    attributes: profileFields,
    include: [
      {
        model: Location,
        as: 'homeLocation',
        attributes: ['id', 'name', 'name_local', 'type', 'slug'],
        include: [
          {
            model: Location,
            as: 'parent',
            attributes: ['id', 'name', 'type', 'slug'],
            include: [
              {
                model: Location,
                as: 'parent',
                attributes: ['id', 'name', 'type', 'slug'],
                include: [
                  {
                    model: Location,
                    as: 'parent',
                    attributes: ['id', 'name', 'type', 'slug']
                  }
                ]
              }
            ]
          }
        ]
      },
      {
        model: UserPoliticalAffiliation,
        as: 'politicalAffiliations',
        include: [
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified', 'politicalPosition'],
          },
        ],
      },
    ]
  });

  if (!user) throw new ServiceError(404, 'User not found.');

  const userJson = user.toJSON();
  const rawUser = await User.findByPk(userId, { attributes: ['password'] });
  userJson.hasPassword = !!(rawUser && rawUser.password);

  return { ...userJson, ...await votingProfile(userJson) };
}

async function updateUserProfile(userId, data) {
  const { username, firstNameNative, lastNameNative, firstNameEn, lastNameEn, nickname, avatar, avatarColor, homeLocationId, profileVisibility, mobileTel, bio, socialLinks, dateOfBirth, professions, interests, expertiseArea, politicalAffiliationStatus, politicalAffiliationOtherText, nationality, twitchChannel } = data;
  const { electoralDistrictSlug } = data;

  const user = await User.findByPk(userId);
  if (!user) throw new ServiceError(404, 'User not found.');

  if (electoralDistrictSlug !== undefined) {
    if (electoralDistrictSlug !== null && (typeof electoralDistrictSlug !== 'string'
      || !Object.hasOwn(districtSlugs, electoralDistrictSlug) || districtSlugs[electoralDistrictSlug] === 'district-state')) {
      throw new ServiceError(400, 'Invalid electoral district.');
    }
    const voting = await votingProfile(user);
    if (voting.votingLocationId && electoralDistrictSlug !== voting.electoralDistrictSlug) {
      throw new ServiceError(400, 'Η εκλογική περιφέρεια καθορίζεται από τον δήμο ψήφου.');
    }
    if (!voting.votingLocationId) user.electoralDistrictSlug = electoralDistrictSlug;
  }

  if (username !== undefined) {
    const usernameResult = normalizeRequiredText(username, 'Username', USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH);
    if (usernameResult.error) throw new ServiceError(400, usernameResult.error);

    if (usernameResult.value !== user.username) {
      const existingUser = await User.findOne({
        where: { username: usernameResult.value, id: { [Op.ne]: user.id } }
      });
      if (existingUser) throw new ServiceError(400, 'Username is already taken.');
      user.username = usernameResult.value;
    }
  }

  const firstNameNativeResult = normalizeOptionalText(firstNameNative, 'First name', undefined, NAME_MAX_LENGTH);
  if (firstNameNativeResult.error) throw new ServiceError(400, firstNameNativeResult.error);
  if (firstNameNativeResult.value !== undefined) user.firstNameNative = firstNameNativeResult.value;

  const lastNameNativeResult = normalizeOptionalText(lastNameNative, 'Last name', undefined, NAME_MAX_LENGTH);
  if (lastNameNativeResult.error) throw new ServiceError(400, lastNameNativeResult.error);
  if (lastNameNativeResult.value !== undefined) user.lastNameNative = lastNameNativeResult.value;

  const firstNameEnResult = normalizeOptionalText(firstNameEn, 'First name (English)', undefined, NAME_MAX_LENGTH);
  if (firstNameEnResult.error) throw new ServiceError(400, firstNameEnResult.error);
  if (firstNameEnResult.value !== undefined) user.firstNameEn = firstNameEnResult.value;

  const lastNameEnResult = normalizeOptionalText(lastNameEn, 'Last name (English)', undefined, NAME_MAX_LENGTH);
  if (lastNameEnResult.error) throw new ServiceError(400, lastNameEnResult.error);
  if (lastNameEnResult.value !== undefined) user.lastNameEn = lastNameEnResult.value;

  const nicknameResult = normalizeOptionalText(nickname, 'Nickname', undefined, NAME_MAX_LENGTH);
  if (nicknameResult.error) throw new ServiceError(400, nicknameResult.error);
  if (nicknameResult.value !== undefined) user.nickname = nicknameResult.value;

  if (avatar !== undefined) {
    if (avatar === null) {
      user.avatar = null;
    } else if (typeof avatar === 'string') {
      const trimmedAvatar = avatar.trim();
      if (trimmedAvatar.length === 0) {
        user.avatar = null;
      } else if (trimmedAvatar.startsWith('/uploads/')) {
        // Allow server-generated upload paths (set by the avatar upload endpoint)
        user.avatar = trimmedAvatar;
      } else {
        const avatarResult = normalizePublicHttpUrl(trimmedAvatar, 'Avatar URL', false);
        if (avatarResult.error) throw new ServiceError(400, avatarResult.error);
        user.avatar = trimmedAvatar;
      }
    } else {
      throw new ServiceError(400, 'Avatar must be a string.');
    }
  }

  if (avatarColor !== undefined) {
    if (avatarColor === null) {
      user.avatarColor = null;
    } else if (typeof avatarColor === 'string') {
      const trimmedColor = avatarColor.trim();
      if (trimmedColor.length === 0) {
        user.avatarColor = null;
      } else if (!VALID_HEX_COLOR_REGEX.test(trimmedColor)) {
        throw new ServiceError(400, 'Avatar color must be a valid hex color (#RGB or #RRGGBB).');
      } else {
        user.avatarColor = trimmedColor;
      }
    } else {
      throw new ServiceError(400, 'Avatar color must be a string.');
    }
  }

  if (data.isDiaspora !== undefined) {
    if (typeof data.isDiaspora !== 'boolean') throw new ServiceError(400, 'isDiaspora must be a boolean.');
    user.isDiaspora = data.isDiaspora;
  }

  if (homeLocationId !== undefined) {
    if (homeLocationId === null) {
      user.homeLocationId = null;
    } else {
      const locationId = parseInt(homeLocationId);
      if (isNaN(locationId)) throw new ServiceError(400, 'Home location ID must be a number.');

      const location = await Location.findByPk(locationId);
      if (!location) throw new ServiceError(404, 'Location not found.');

      user.homeLocationId = locationId;
    }
  }

  if (profileVisibility !== undefined) {
    const normalizedProfileVisibility = String(profileVisibility || '').trim().toLowerCase();
    if (!isValidProfileVisibility(normalizedProfileVisibility)) {
      throw new ServiceError(400, `profileVisibility must be one of: ${VALID_PROFILE_VISIBILITY.join(', ')}.`);
    }
    user.profileVisibility = normalizedProfileVisibility;
  }

  if (mobileTel !== undefined) {
    if (mobileTel === null || mobileTel === '') {
      user.mobileTel = null;
    } else if (typeof mobileTel !== 'string') {
      throw new ServiceError(400, 'Mobile phone must be a string.');
    } else {
      const trimmed = mobileTel.trim();
      if (trimmed.length > MOBILE_TEL_MAX_LENGTH) {
        throw new ServiceError(400, `Mobile phone must be at most ${MOBILE_TEL_MAX_LENGTH} characters.`);
      }
      user.mobileTel = trimmed || null;
    }
  }

  if (bio !== undefined) {
    if (bio === null || bio === '') {
      user.bio = null;
    } else if (typeof bio !== 'string') {
      throw new ServiceError(400, 'Bio must be a string.');
    } else {
      const trimmed = bio.trim();
      if (trimmed.length > BIO_MAX_LENGTH) {
        throw new ServiceError(400, `Bio must be at most ${BIO_MAX_LENGTH} characters.`);
      }
      user.bio = trimmed || null;
    }
  }

  if (socialLinks !== undefined) {
    if (socialLinks === null) {
      user.socialLinks = null;
    } else if (typeof socialLinks !== 'object' || Array.isArray(socialLinks)) {
      throw new ServiceError(400, 'Social links must be an object.');
    } else {
      const sanitized = {};
      for (const [key, val] of Object.entries(socialLinks)) {
        if (!ALLOWED_SOCIAL_KEYS.has(key)) {
          throw new ServiceError(400, `Unknown social link key: ${key}.`);
        }
        if (val === null || val === '') continue;
        if (typeof val !== 'string') {
          throw new ServiceError(400, `Social link value for "${key}" must be a string.`);
        }
        let parsedUrl;
        try {
          parsedUrl = new URL(val.trim());
        } catch {
          throw new ServiceError(400, `Social link "${key}" is not a valid URL.`);
        }
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          throw new ServiceError(400, `Social link "${key}" must use HTTP or HTTPS.`);
        }
        sanitized[key] = val.trim();
      }
      user.socialLinks = Object.keys(sanitized).length > 0 ? sanitized : null;
    }
  }

  if (dateOfBirth !== undefined) {
    if (dateOfBirth === null || dateOfBirth === '') {
      user.dateOfBirth = null;
    } else {
      const dob = new Date(dateOfBirth);
      if (isNaN(dob.getTime())) {
        throw new ServiceError(400, 'Date of birth is not a valid date.');
      }
      const ageDiff = Date.now() - dob.getTime();
      const ageYears = Math.floor(ageDiff / (1000 * 60 * 60 * 24 * DAYS_PER_YEAR));
      if (ageYears < 13) {
        throw new ServiceError(400, 'You must be at least 13 years old.');
      }
      if (ageYears > 120) {
        throw new ServiceError(400, 'Date of birth indicates an age over 120 years, which is not valid.');
      }
      user.dateOfBirth = dateOfBirth;
    }
  }

  if (professions !== undefined) {
    if (professions === null) {
      user.professions = null;
    } else if (!Array.isArray(professions)) {
      throw new ServiceError(400, 'Professions must be an array.');
    } else if (professions.length > MAX_PROFESSIONS) {
      throw new ServiceError(400, `You can add at most ${MAX_PROFESSIONS} professions.`);
    } else {
      try {
        const validated = professions.map(validateProfessionalIdentity);
        user.professions = validated.length > 0 ? validated : null;
      } catch (err) {
        throw new ServiceError(400, err.message);
      }
    }
  }

  if (interests !== undefined) {
    if (interests === null) {
      user.interests = null;
    } else if (!Array.isArray(interests)) {
      throw new ServiceError(400, 'Interests must be an array.');
    } else if (interests.length > MAX_INTERESTS) {
      throw new ServiceError(400, `You can add at most ${MAX_INTERESTS} interests.`);
    } else {
      for (const item of interests) {
        if (!item || typeof item !== 'object') throw new ServiceError(400, 'Each interest must be an object.');
        if (!item.categoryId || typeof item.categoryId !== 'string') throw new ServiceError(400, 'Each interest must have a categoryId.');
        if (!item.interestId || typeof item.interestId !== 'string') throw new ServiceError(400, 'Each interest must have an interestId.');
      }
      user.interests = interests.length > 0 ? interests : null;
    }
  }

  if (expertiseArea !== undefined) {
    if (expertiseArea === null) {
      user.expertiseArea = null;
    } else if (!Array.isArray(expertiseArea)) {
      throw new ServiceError(400, 'Expertise area must be an array.');
    } else if (expertiseArea.length > MAX_EXPERTISE_AREAS) {
      throw new ServiceError(400, `You can add at most ${MAX_EXPERTISE_AREAS} expertise areas.`);
    } else {
      try {
        const validated = validateExpertiseTagIds(expertiseArea);
        user.expertiseArea = validated.length > 0 ? validated : null;
      } catch (err) {
        throw new ServiceError(400, err.message);
      }
    }
  }

  if (politicalAffiliationStatus !== undefined) {
    if (politicalAffiliationStatus === null || politicalAffiliationStatus === '') {
      user.politicalAffiliationStatus = null;
    } else if (!VALID_POLITICAL_AFFILIATION_STATUSES.has(politicalAffiliationStatus)) {
      throw new ServiceError(400, 'Invalid political affiliation status.');
    } else {
      user.politicalAffiliationStatus = politicalAffiliationStatus;
    }
  }

  if (politicalAffiliationOtherText !== undefined) {
    const otherTextResult = normalizeOptionalText(
      politicalAffiliationOtherText,
      'Political affiliation note',
      undefined,
      POLITICAL_AFFILIATION_OTHER_MAX_LENGTH
    );
    if (otherTextResult.error) throw new ServiceError(400, otherTextResult.error);
    user.politicalAffiliationOtherText = otherTextResult.value ?? null;
  }

  if (user.politicalAffiliationStatus !== 'other') {
    user.politicalAffiliationOtherText = null;
  }

  if (user.changed('politicalAffiliationStatus') || user.changed('politicalAffiliationOtherText')) {
    if (user.politicalAffiliationStatus && data.politicsConsent !== true) {
      throw new ServiceError(400, 'Απαιτείται ρητή συγκατάθεση για την πολιτική τοποθέτηση.');
    }
    user.politicsConsentAt = user.politicalAffiliationStatus ? new Date() : null;
  }

  if (nationality !== undefined) {
    if (nationality === null || nationality === '') {
      user.nationality = null;
    } else {
      const trimmed = String(nationality).trim().toUpperCase();
      if (trimmed.length > 5) {
        throw new ServiceError(400, 'Nationality code must be at most 5 characters.');
      }
      user.nationality = trimmed || null;
    }
  }

  if (twitchChannel !== undefined) {
    const trimmedChannel = typeof twitchChannel === 'string' ? twitchChannel.trim() : twitchChannel;
    const nextChannel = twitchChannel === '' ? null : trimmedChannel;
    if (nextChannel !== (user.twitchChannel || null)) {
      const isEligible = user.isVerified === true || ['admin', 'moderator', 'editor'].includes(user.role);
      if (!isEligible) {
        throw new ServiceError(403, 'Only verified users or privileged roles can set a Twitch channel.');
      }
      if (nextChannel !== null) {
        if (typeof nextChannel !== 'string') {
          throw new ServiceError(400, 'Twitch channel must be a string.');
        }
        if (!/^[a-zA-Z0-9_]{1,50}$/.test(nextChannel)) {
          throw new ServiceError(400, 'Twitch channel name may only contain letters, numbers, and underscores (max 50 characters).');
        }
      }
      user.twitchChannel = nextChannel;
    }
  }

  await sequelize.transaction(async transaction => {
    const current = await User.findByPk(user.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!current || current.disabledAt) throw new ServiceError(404, 'User not found.');
    if (homeLocationId !== undefined) {
      // A stale form must not leave the profile and location index disagreeing.
      if (current.homeLocationId !== user.previous('homeLocationId') && current.homeLocationId !== user.homeLocationId) {
        throw new ServiceError(409, 'Home location changed. Please refresh and try again.');
      }
      const where = { entity_type: 'user', entity_id: user.id };
      if (user.homeLocationId === null) {
        if (current.homeLocationId !== null) {
          await LocationLink.destroy({ where: { ...where, location_id: current.homeLocationId }, transaction });
        }
      } else {
        const [link] = await LocationLink.findOrCreate({
          where, defaults: { location_id: user.homeLocationId }, transaction,
        });
        if (link.location_id !== user.homeLocationId) await link.update({ location_id: user.homeLocationId }, { transaction });
      }
    }
    await user.save({ transaction });
  });
  await notifyRegistrationArea(user);

  const updatedUser = await User.findByPk(user.id, {
    attributes: profileFields
  });

  for (const [field, value] of Object.entries(await votingProfile(updatedUser))) {
    updatedUser.setDataValue(field, value);
  }
  return updatedUser;
}

// Lock the current admins in a consistent order before locking a deletion or
// demotion target. Concurrent removals must see the previous committed change.
async function lockAdmins(transaction) {
  return User.findAll({
    where: { role: 'admin', disabledAt: null }, attributes: ['id', 'role', 'username'],
    order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
  });
}

function requireRemainingAdmin(user, admins) {
  if (user.role === 'admin' && !admins.some(admin => admin.id !== user.id)) {
    throw new ServiceError(400, 'At least one admin must remain.');
  }
}

async function clearPrivateParticipation(userId, transaction) {
  const q = sequelize.getQueryInterface();
  for (const table of [
    'LegalLibraryVotes', 'MunicipalDeclarations', 'PollVotes', 'ProfileVoteShowcases', 'FoundingInterests', 'ProductVisits', 'GeoVisits', 'Bookmarks',
    'PositionVotes', 'ProjectVotes', 'CivicQuestionVotes', 'DreamTeamVotes', 'SuggestionVotes', 'InitiativeSupports',
  ]) {
    await q.bulkDelete(table, { userId }, { transaction });
  }
  await q.bulkDelete('PersonVotes', { voterId: userId }, { transaction });
  await q.bulkDelete('LocationElectionVotes', { voterId: userId }, { transaction });
  // Signed legal records have a separate retention decision. End optional publication.
  await q.bulkUpdate('FoundingSignatures', { userId: null, publicName: null }, { userId }, { transaction });
}

async function deleteUserAccount(userId, password, mode) {
  if (!mode || !['purge', 'anonymize'].includes(mode)) {
    throw new ServiceError(400, 'Invalid mode. Must be "purge" or "anonymize".');
  }

  const user = await User.findByPk(userId);
  if (!user) throw new ServiceError(404, 'User not found.');

  if (user.password) {
    const passwordResult = normalizeRequiredText(password, 'Password', 1);
    if (passwordResult.error) throw new ServiceError(400, passwordResult.error);

    const isValidPassword = await user.comparePassword(passwordResult.value);
    if (!isValidPassword) throw new ServiceError(400, 'Incorrect password.');
  }

  await sequelize.transaction(async t => {
    const admins = await lockAdmins(t);
    const current = await User.findByPk(userId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!current || current.disabledAt || current.sessionVersion !== user.sessionVersion) {
      throw new ServiceError(409, 'Account changed. Please sign in again.');
    }
    requireRemainingAdmin(current, admins);
    await clearPrivateParticipation(current.id, t);
    if (mode === 'purge') {
      await LocationLink.destroy({ where: { entity_type: 'user', entity_id: user.id }, transaction: t });
      await Follow.destroy({
        where: { [Op.or]: [{ followerId: user.id }, { followingId: user.id }] },
        transaction: t
      });
      await Article.destroy({ where: { authorId: user.id }, transaction: t });
      const userPolls = await Poll.findAll({ where: { creatorId: user.id }, attributes: ['id'], transaction: t });
      if (userPolls.length > 0) {
        const pollIds = userPolls.map((p) => p.id);
        await PollVote.destroy({ where: { pollId: pollIds }, transaction: t });
        await PollOption.destroy({ where: { pollId: pollIds }, transaction: t });
        await Poll.destroy({ where: { creatorId: user.id }, transaction: t });
      }
      await current.destroy({ transaction: t });
    } else {
      await sequelize.getQueryInterface().bulkDelete('BorrowerMemberships', { userId: user.id }, { transaction: t });
      await current.update({ termsVersion: null, termsAcceptedAt: null, politicsConsentAt: null }, { transaction: t });
      await anonymizeAccount(sequelize.getQueryInterface(), user.id, t);
    }
  });
}

async function adminDeleteUser(actorId, actorRole, targetId, actorUsername) {
  if (actorRole !== 'admin') {
    throw new ServiceError(403, 'Only admins can delete users.');
  }

  if (actorId === targetId) {
    throw new ServiceError(400, 'You cannot delete your own account using this action.');
  }

  await sequelize.transaction(async (t) => {
    const target = await User.findByPk(targetId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!target) throw new ServiceError(404, 'User not found.');
    if (target.role === 'admin') throw new ServiceError(403, 'Cannot delete another admin.');
    if (target.claimStatus !== null) {
      throw new ServiceError(400, 'Cannot delete person profiles here. Use the person profiles admin instead.');
    }
    await LocationLink.destroy({ where: { entity_type: 'user', entity_id: target.id }, transaction: t });
    await Follow.destroy({
      where: { [Op.or]: [{ followerId: target.id }, { followingId: target.id }] },
      transaction: t
    });
    await clearPrivateParticipation(target.id, t);
    await Article.destroy({ where: { authorId: target.id }, transaction: t });
    const userPolls = await Poll.findAll({ where: { creatorId: target.id }, attributes: ['id'], transaction: t });
    if (userPolls.length > 0) {
      const pollIds = userPolls.map((p) => p.id);
      await PollVote.destroy({ where: { pollId: pollIds }, transaction: t });
      await PollOption.destroy({ where: { pollId: pollIds }, transaction: t });
      await Poll.destroy({ where: { creatorId: target.id }, transaction: t });
    }
    await target.destroy({ transaction: t });
    await recordAdminActivity({ id: actorId, username: actorUsername }, 'account_removed', target.id, {}, t);
  });
}

async function getUsers(actorId, actorRole) {
  const baseQuery = {
    attributes: ['id', 'username', 'email', 'role', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'homeLocationId', 'createdAt', 'isVerified', 'claimStatus'],
    include: [
      {
        model: Location,
        as: 'homeLocation',
        attributes: ['id', 'name', 'type', 'slug'],
        required: false
      }
    ],
    order: [['createdAt', 'DESC']]
  };

  let users;
  let stats;

  if (actorRole === 'admin') {
    users = await User.findAll(baseQuery);
    stats = await buildUserStats();
  } else {
    const actor = await User.findByPk(actorId, {
      attributes: ['id', 'role']
    });

    if (!actor || actor.role !== 'moderator') {
      throw new ServiceError(403, 'Insufficient permissions.');
    }

    const manageableLocationIds = await getModeratorScopeLocationIds(actorId);

    if (manageableLocationIds.length === 0) {
      throw new ServiceError(403, 'Moderator must have an assigned location to manage moderators.');
    }

    users = await User.findAll({
      ...baseQuery,
      where: { homeLocationId: { [Op.in]: manageableLocationIds } }
    });

    stats = buildUserStatsFromList(users);
  }

  return { users, stats };
}

async function getAdminUsers(actorId, actorRole, { userId, search, role, verified, placeholder = 'false', page, limit } = {}) {
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const whereClause = {};
  if (userId !== undefined) {
    const parsedId = normalizeInteger(userId, 'User ID', 1, 2147483647);
    if (parsedId.error) throw new ServiceError(400, parsedId.error);
    whereClause.id = parsedId.value;
  }

  // Search by text (username, email, name)
  if (search && typeof search === 'string' && search.trim()) {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    const sanitizedRaw = sanitizeForLike(search.trim());
    const sanitizedNorm = sanitizeForLike(normalizeGreek(search.trim()));
    const conditions = [
      { username: { [likeOp]: `%${sanitizedRaw}%` } },
      { email: { [likeOp]: `%${sanitizedRaw}%` } },
      { firstNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
      { lastNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
      { firstNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
      { lastNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
      { nickname: { [likeOp]: `%${sanitizedRaw}%` } },
    ];
    if (sanitizedNorm !== sanitizedRaw) {
      conditions.push(
        { username: { [likeOp]: `%${sanitizedNorm}%` } },
        { firstNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
        { lastNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
        { firstNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
        { lastNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
        { nickname: { [likeOp]: `%${sanitizedNorm}%` } }
      );
    }
    whereClause[Op.or] = conditions;
  }

  // Filter by role
  if (role && typeof role === 'string') {
    whereClause.role = role;
  }

  // Filter by verification status
  if (verified === 'true') {
    whereClause.isVerified = true;
  } else if (verified === 'false') {
    whereClause.isVerified = false;
  }

  // Filter by claim status (person profiles have claimStatus !== null)
  if (placeholder === 'true') {
    whereClause.claimStatus = { [Op.ne]: null };
  } else if (placeholder !== 'all') {
    whereClause.claimStatus = null;
  }

  // Scope for moderators
  if (actorRole !== 'admin') {
    const actor = await User.findByPk(actorId, {
      attributes: ['id', 'role']
    });

    if (!actor || actor.role !== 'moderator') {
      throw new ServiceError(403, 'Insufficient permissions.');
    }

    const manageableLocationIds = await getModeratorScopeLocationIds(actorId);
    if (manageableLocationIds.length > 0) {
      whereClause.homeLocationId = { [Op.in]: manageableLocationIds };
    } else {
      return { users: [], stats: null, pagination: { currentPage: pageNum, totalPages: 0, totalItems: 0, itemsPerPage: limitNum } };
    }
  }

  const query = {
    distinct: true,
    where: whereClause,
    attributes: ['id', 'username', 'email', 'role', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'homeLocationId', 'createdAt', 'isVerified', 'claimStatus', 'parliamentaryPublisherName', 'pollVotingBlocked', 'emailVerified', 'nationality'],
    include: [
      {
        model: Location,
        as: 'homeLocation',
        attributes: ['id', 'name', 'type', 'slug'],
        required: false
      },
      {
        model: UserLocationRole,
        as: 'locationRoleAssignments',
        attributes: ['id', 'locationId', 'roleKey'],
        include: [
          {
            model: Location,
            as: 'location',
            attributes: ['id', 'name', 'type', 'slug'],
            required: false
          }
        ],
        required: false
      }
    ],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: limitNum,
    offset
  };
  const { count, rows } = await User.findAndCountAll(query);
  const totalPages = Math.ceil(count / limitNum);
  const currentPage = Math.min(pageNum, Math.max(totalPages, 1));
  const users = currentPage === pageNum ? rows : await User.findAll({ ...query, offset: (currentPage - 1) * limitNum });
  const stats = await buildUserStats(whereClause);

  return {
    users: users.map(user => {
      const row = user.toJSON();
      row.verificationBlockers = missingVerificationRequirements(user).map(({ code }) => code);
      delete row.nationality;
      delete row.emailVerified;
      return row;
    }),
    stats,
    pagination: {
      currentPage,
      totalPages,
      totalItems: count,
      itemsPerPage: limitNum
    }
  };
}

async function getUserStats(actorId, actorRole) {
  if (actorRole === 'admin') {
    return await buildUserStats();
  }

  const actor = await User.findByPk(actorId, {
    attributes: ['id', 'role']
  });

  if (!actor || actor.role !== 'moderator') {
    throw new ServiceError(403, 'Insufficient permissions.');
  }

  const manageableLocationIds = await getModeratorScopeLocationIds(actorId);
  if (manageableLocationIds.length === 0) {
    throw new ServiceError(403, 'Moderator must have an assigned location to view scoped stats.');
  }

  const users = await User.findAll({
    where: { homeLocationId: { [Op.in]: manageableLocationIds }, claimStatus: null },
    attributes: ['id', 'role']
  });

  return buildUserStatsFromList(users);
}

async function updateUserRole(actorId, actorRole, targetId, role, locationId) {
  const allowedRoles = ['admin', 'moderator', 'editor', 'viewer'];
  if (!allowedRoles.includes(role)) {
    throw new ServiceError(400, 'Invalid role.');
  }

  let updatedUser = null;
  let roleAlreadySet = false;
  let validatedModeratorLocationId = null;

  if (role === 'moderator') {
    const locationValidation = normalizeInteger(locationId, 'Location ID', 1);
    if (locationValidation.error) {
      throw new ServiceError(400, 'Location ID is required when assigning moderator role.');
    }

    const location = await Location.findByPk(locationValidation.value, { attributes: ['id'] });
    if (!location) throw new ServiceError(404, 'Location not found.');

    validatedModeratorLocationId = locationValidation.value;
  }

  await sequelize.transaction(async (transaction) => {
    const admins = await lockAdmins(transaction);
    const actingUser = admins.find(admin => admin.id === actorId);
    if (actorRole !== 'admin' || !actingUser) throw new ServiceError(403, 'Only admins can change global roles.');

    const user = await User.findByPk(targetId, {
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (!user) {
      const err = new Error('User not found.');
      err.status = 404;
      throw err;
    }

    if (user.disabledAt) throw new ServiceError(409, 'Account is disabled.');

    if (role === 'moderator') {
      const error = await validateModeratorAssignment(user, validatedModeratorLocationId, transaction);
      if (error) throw new ServiceError(error.status, error.message);
    }

    const previousRole = user.role;
    const isSameRole = previousRole === role;

    if (isSameRole && role !== 'moderator') {
      roleAlreadySet = true;
      updatedUser = user;
      return;
    }

    if (role !== 'admin') requireRemainingAdmin(user, admins);

    // Update the user's global role (homeLocationId is NOT changed for moderator assignments)
    user.role = role;
    await user.save({ transaction });

    if (previousRole === 'regional_admin') {
      await UserLocationRole.destroy({
        where: { userId: user.id, roleKey: 'regional_admin' },
        transaction,
      });
    }

    // Upsert the UserLocationRole record for moderator assignments
    let assignmentCreated = false;
    if (role === 'moderator') {
      [, assignmentCreated] = await UserLocationRole.findOrCreate({
        where: { userId: user.id, locationId: validatedModeratorLocationId, roleKey: 'moderator' },
        transaction,
      });
    } else {
      // When demoting from moderator, remove all moderator location assignments
      if (!isSameRole) {
        await UserLocationRole.destroy({
          where: { userId: user.id, roleKey: 'moderator' },
          transaction,
        });
      }
    }

    if (!isSameRole || assignmentCreated) {
      await recordAdminActivity(actingUser, 'role_changed', user.id, {
        previousRole, role, ...(validatedModeratorLocationId && { locationId: validatedModeratorLocationId }),
      }, transaction);
    }

    updatedUser = await User.findByPk(user.id, {
      transaction,
      attributes: ['id', 'username', 'email', 'role', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'homeLocationId', 'createdAt'],
      include: [
        {
          model: Location,
          as: 'homeLocation',
          attributes: ['id', 'name', 'type', 'slug'],
          required: false
        }
      ]
    });
  });

  return { user: updatedUser, stats: await buildUserStats(), roleAlreadySet };
}

const verificationRequirements = [
  { field: 'emailVerified', code: 'PREREQ_EMAIL_NOT_VERIFIED', message: 'User has not verified their email address.' },
  { field: 'nationality', code: 'PREREQ_NATIONALITY_MISSING', message: 'User has not set their nationality.' },
  { field: 'homeLocationId', code: 'PREREQ_LOCATION_MISSING', message: 'User has not set their home location.' },
];

function missingVerificationRequirements(user) {
  return verificationRequirements.filter(({ field }) => !user[field]);
}

async function verifyUser(actorId, actorRole, actorHomeLocationId, targetId, isVerified) {
  if (!targetId) throw new ServiceError(400, 'Invalid user id.');
  if (typeof isVerified !== 'boolean') throw new ServiceError(400, 'isVerified must be a boolean.');

  const actor = await User.findByPk(actorId, { attributes: ['id', 'role'] });
  if (!actor || !['admin', 'moderator'].includes(actor.role)) throw new ServiceError(403, 'Insufficient permissions.');

  const target = await User.findOne({ where: { id: targetId, disabledAt: null } });
  if (!target) throw new ServiceError(404, 'User not found.');

  if (actor.role === 'moderator') {
    const manageableIds = await getModeratorScopeLocationIds(actorId);
    if (manageableIds.length === 0) {
      throw new ServiceError(403, 'Moderator must have an assigned location.');
    }
    if (!target.homeLocationId || !manageableIds.includes(Number(target.homeLocationId))) {
      throw new ServiceError(403, 'Target user is not within your manageable scope.');
    }
  }

  if (isVerified) {
    const [missing] = missingVerificationRequirements(target);
    if (missing) {
      const err = new ServiceError(400, missing.message);
      err.code = missing.code;
      throw err;
    }

    target.isVerified = true;
    target.verifiedAt = new Date();
    target.verifiedByUserId = actor.id;
    // For scope tracking, use the first assigned moderator location
    if (actor.role !== 'admin') {
      const firstAssignment = await UserLocationRole.findOne({
        where: { userId: actorId, roleKey: 'moderator' },
        order: [['createdAt', 'ASC']],
        attributes: ['locationId'],
      });
      target.verifiedScopeLocationId = firstAssignment ? firstAssignment.locationId : null;
    } else {
      target.verifiedScopeLocationId = null;
    }
  } else {
    target.isVerified = false;
    target.parliamentaryPublisherName = null;
    target.verifiedAt = null;
    target.verifiedByUserId = null;
    target.verifiedScopeLocationId = null;
  }

  await target.save();

  return {
    id: target.id, isVerified: target.isVerified, verifiedAt: target.verifiedAt,
    verifiedByUserId: target.verifiedByUserId, verifiedScopeLocationId: target.verifiedScopeLocationId,
  };
}

// Contact-page discovery is public for every visitor, including signed-in admins.
async function getContactPeople() {
  // Acknowledgements are curated; account age alone does not imply a contribution.
  const earlyMemberUsernames = ['Simeon', 'mariosliviri', 'Panos'];
  const query = {
    where: {
      claimStatus: null,
      profileVisibility: PROFILE_VISIBILITY.PUBLIC,
      username: { [Op.ne]: null, [Op.notIn]: [''] },
    },
    attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'avatarColor', 'createdAt', 'isVerified'],
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
  };
  const [admins, earlyMembers] = await Promise.all([
    User.findAll({ ...query, where: { ...query.where, role: 'admin' } }),
    User.findAll({ ...query, where: { ...query.where, username: { [Op.in]: earlyMemberUsernames } } }),
  ]);
  return {
    admins,
    earlyMembers: earlyMemberUsernames.flatMap((username) => earlyMembers.filter((user) => user.username === username)),
  };
}

async function getPublicUserProfile(userId, viewer = null) {
  if (!userId) throw new ServiceError(400, 'Invalid user id.');

  const user = await User.findOne({
    where: { id: userId },
    attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'avatar', 'avatarColor', 'createdAt', 'bio', 'socialLinks', 'isVerified', 'professions', 'interests', 'expertiseArea', 'displayBadgeSlug', 'displayBadgeTier', 'politicalAffiliationStatus', 'politicalAffiliationOtherText', 'twitchChannel', 'profileVisibility', 'profileCommentsEnabled', 'profileCommentsLocked', 'homeLocationId', 'personHistory'],
    include: [
      {
        model: Location,
        as: 'homeLocation',
        attributes: ['id', 'name', 'type', 'slug'],
        include: [
          {
            model: Location,
            as: 'parent',
            attributes: ['id', 'name', 'type', 'slug'],
            include: [
              {
                model: Location,
                as: 'parent',
                attributes: ['id', 'name', 'type', 'slug'],
                include: [
                  {
                    model: Location,
                    as: 'parent',
                    attributes: ['id', 'name', 'type', 'slug']
                  }
                ]
              }
            ]
          }
        ]
      },
      {
        model: UserPoliticalAffiliation,
        as: 'politicalAffiliations',
        include: [
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified', 'politicalPosition'],
          },
        ],
      },
    ],
  });

  if (!user) throw new ServiceError(404, 'User not found or not visible.');
  const isPrivileged = viewer && ['admin', 'moderator'].includes(viewer.role);
  const isOwner = viewer && Number(viewer.id) === Number(user.id);
  const isAuthenticated = !!viewer;
  if (!canViewProfile({
    profileVisibility: user.profileVisibility,
    isAuthenticated,
    isOwner,
    isPrivileged,
  })) {
    throw new ServiceError(404, 'User not found or not visible.');
  }
  return user;
}

async function getPublicUserProfileByUsername(username, viewer = null) {
  if (!username || typeof username !== 'string' || username.trim() === '') {
    throw new ServiceError(400, 'Invalid username.');
  }

  const user = await User.findOne({
    where: { username: username.trim() },
    attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'avatar', 'avatarColor', 'createdAt', 'bio', 'socialLinks', 'isVerified', 'professions', 'interests', 'expertiseArea', 'displayBadgeSlug', 'displayBadgeTier', 'politicalAffiliationStatus', 'politicalAffiliationOtherText', 'twitchChannel', 'profileVisibility', 'profileCommentsEnabled', 'profileCommentsLocked', 'homeLocationId', 'personHistory'],
    include: [
      {
        model: Location,
        as: 'homeLocation',
        attributes: ['id', 'name', 'type', 'slug'],
        include: [
          {
            model: Location,
            as: 'parent',
            attributes: ['id', 'name', 'type', 'slug'],
            include: [
              {
                model: Location,
                as: 'parent',
                attributes: ['id', 'name', 'type', 'slug'],
                include: [
                  {
                    model: Location,
                    as: 'parent',
                    attributes: ['id', 'name', 'type', 'slug']
                  }
                ]
              }
            ]
          }
        ]
      },
      {
        model: UserPoliticalAffiliation,
        as: 'politicalAffiliations',
        include: [
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified', 'politicalPosition'],
          },
        ],
      },
    ],
  });

  if (!user) throw new ServiceError(404, 'User not found or not visible.');
  const isPrivileged = viewer && ['admin', 'moderator'].includes(viewer.role);
  const isOwner = viewer && Number(viewer.id) === Number(user.id);
  const isAuthenticated = !!viewer;
  if (!canViewProfile({
    profileVisibility: user.profileVisibility,
    isAuthenticated,
    isOwner,
    isPrivileged,
  })) {
    throw new ServiceError(404, 'User not found or not visible.');
  }
  return user;
}

async function searchUsers(search, page, limit, expertiseArea, locationId, taxonomyQuery = null, viewer = null) {
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const whereClause = {
    claimStatus: null,
    profileVisibility: { [Op.in]: getDiscoverableVisibilities(!!viewer) },
  };

  if (search && typeof search === 'string') {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    const sanitizedRaw = sanitizeForLike(search);
    const sanitizedNorm = sanitizeForLike(normalizeGreek(search));
    const conditions = [
      { username: { [likeOp]: `%${sanitizedRaw}%` } },
      { firstNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
      { lastNameNative: { [likeOp]: `%${sanitizedRaw}%` } },
      { firstNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
      { lastNameEn: { [likeOp]: `%${sanitizedRaw}%` } },
      { nickname: { [likeOp]: `%${sanitizedRaw}%` } },
    ];
    if (sanitizedNorm !== sanitizedRaw) {
      conditions.push(
        { username: { [likeOp]: `%${sanitizedNorm}%` } },
        { firstNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
        { lastNameNative: { [likeOp]: `%${sanitizedNorm}%` } },
        { firstNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
        { lastNameEn: { [likeOp]: `%${sanitizedNorm}%` } },
        { nickname: { [likeOp]: `%${sanitizedNorm}%` } }
      );
    }
    whereClause[Op.or] = conditions;
  }

  if (expertiseArea && typeof expertiseArea === 'string') {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    whereClause.expertiseArea = { [likeOp]: `%${expertiseArea.replace(/[%_\\]/g, '\\$&')}%` };
  }

  if (locationId) {
    const parsedLocationId = parseInt(locationId, 10);
    if (!isNaN(parsedLocationId)) {
      const locationIds = await getDescendantLocationIds(parsedLocationId, true);
      whereClause.homeLocationId = { [Op.in]: locationIds };
    }
  }

  // Taxonomy pre-filter at DB level: use LIKE on the professions JSON text to narrow
  // down candidates by domainId before in-memory scoring.
  const hasProfessionalFilter = taxonomyQuery && (
    taxonomyQuery.domainId ||
    taxonomyQuery.professionId ||
    taxonomyQuery.specializationId ||
    taxonomyQuery.subspecializationId ||
    taxonomyQuery.employmentType ||
    taxonomyQuery.availableForHire === true ||
    (Array.isArray(taxonomyQuery.serviceModes) && taxonomyQuery.serviceModes.length > 0) ||
    (Array.isArray(taxonomyQuery.expertiseTags) && taxonomyQuery.expertiseTags.length > 0)
  );
  if (taxonomyQuery?.domainId) {
    const isPostgres = dbConfig.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    const safeDomainId = taxonomyQuery.domainId.replace(/[%_\\]/g, '\\$&');
    whereClause.professions = { [likeOp]: `%"domainId":"${safeDomainId}"%` };
  }

  const userAttributes = [
    'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
    'nickname', 'avatar', 'avatarColor', 'isVerified', 'claimStatus',
    'professions', 'expertiseArea', 'politicalAffiliationStatus', 'politicalAffiliationOtherText', 'createdAt', 'displayBadgeSlug', 'displayBadgeTier',
  ];
  const affiliationInclude = [{
    model: UserPoliticalAffiliation,
    as: 'politicalAffiliations',
    include: [{
      model: Organization,
      as: 'organization',
      attributes: ['id', 'name', 'slug', 'type', 'logo', 'politicalPosition'],
    }],
  }];

  // When professional filtering is active, fetch matching rows for precise in-memory filtering/scoring then paginate.
  if (hasProfessionalFilter) {
    const allUsers = await User.findAll({
      where: whereClause,
      attributes: userAttributes,
      include: affiliationInclude,
      order: [['username', 'ASC']],
    });

    const scored = allUsers
      .map((u) => u.toJSON())
      .filter((plain) => professionalQueryMatches(
        { professions: plain.professions, expertiseArea: plain.expertiseArea },
        taxonomyQuery,
      ))
      .map((plain) => {
        plain._relevanceScore = scoreSpecialistMatch(
          { professions: plain.professions, expertiseArea: plain.expertiseArea },
          taxonomyQuery,
        );
        return plain;
      });

    scored.sort((a, b) =>
      b._relevanceScore - a._relevanceScore ||
      (a.username || '').localeCompare(b.username || ''),
    );

    const count = scored.length;
    const paginated = scored.slice(offset, offset + limitNum);
    const totalPages = Math.ceil(count / limitNum);

    return {
      users: paginated,
      pagination: {
        currentPage: pageNum,
        totalPages,
        totalItems: count,
        itemsPerPage: limitNum,
      },
    };
  }

  const { count, rows: users } = await User.findAndCountAll({
    where: whereClause,
    attributes: userAttributes,
    include: affiliationInclude,
    distinct: true,
    order: [['username', 'ASC']],
    limit: limitNum,
    offset,
  });

  const totalPages = Math.ceil(count / limitNum);

  return {
    users,
    pagination: {
      currentPage: pageNum,
      totalPages,
      totalItems: count,
      itemsPerPage: limitNum,
    },
  };
}

async function getPublicUserStats() {
  const [
    totalUsers,
    registeredUsers,
    claimFlowProfiles,
    hiddenUsers,
    unclaimedProfiles,
  ] = await Promise.all([
    User.count(),
    // Real registered users: never in claim flow.
    User.count({ where: { claimStatus: { [Op.is]: null } } }),
    // Public-person profile rows: unclaimed/pending/claimed/rejected.
    User.count({ where: { claimStatus: { [Op.not]: null } } }),
    User.count({ where: { profileVisibility: PROFILE_VISIBILITY.HIDDEN } }),
    User.count({ where: { claimStatus: 'unclaimed' } }),
  ]);

  return {
    totalUsers,
    totalProfiles: totalUsers,
    hiddenUsers,
    registeredUsers,
    claimFlowProfiles,
    unclaimedProfiles,
    publicUsers: claimFlowProfiles, // legacy field name kept for compatibility
    searchableUsers: Math.max(totalUsers - hiddenUsers, 0),
    nonSearchableUsers: hiddenUsers,
  };
}

async function isUsernameAvailable(username, excludeUserId) {
  const where = { username };
  if (excludeUserId) {
    where.id = { [Op.ne]: excludeUserId };
  }
  const existing = await User.findOne({ where, attributes: ['id'] });
  return !existing;
}

module.exports = {
  ServiceError,
  buildUserStats,
  buildUserStatsFromList,
  getUserStatsForModeratorScope,
  votingProfile,
  getUserProfile,
  updateUserProfile,
  deleteUserAccount,
  adminDeleteUser,
  getUsers,
  getAdminUsers,
  getUserStats,
  updateUserRole,
  verifyUser,
  getContactPeople,
  getPublicUserProfile,
  getPublicUserProfileByUsername,
  searchUsers,
  getPublicUserStats,
  isUsernameAvailable
};
