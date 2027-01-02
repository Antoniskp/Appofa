'use strict';
const { logFailure } = require('../utils/logFailure');

const { countryCondition } = require('../utils/directoryCountry');

const { Op } = require('sequelize');
const {
  Organization,
  OrganizationMember,
  OrganizationClaimRequest,
  OrganizationAnalytics,
  OrganizationRole,
  User,
  Location,
  LocationLink,
  Poll,
  PollOption,
  PollVote,
  Suggestion,
  sequelize,
} = require('../models');
const organizationService = require('../services/organizationService');
const pollAudience = require('../services/pollAudience');
const pollAttachments = require('../services/pollAttachmentService');
const { notifyOrgInvite, notifyOrgJoinApproved, notifyOrgMemberRemoved } = require('../services/notificationService');
const { normalizeRequiredText, normalizeEnum, normalizeOptionalText, normalizeEmail, normalizePublicHttpUrl } = require('../utils/validators');
const { isActiveMember, isOrgAdmin, isRepresentative } = require('../utils/organizationUtils');
const { sanitizePoll, shouldHideCreator } = require('../services/pollService');
const { shouldHideSuggestionAuthor } = require('../utils/suggestionAuthorVisibility');
const { randomUUID } = require('crypto');
const organizationContentConfig = require('../../config/organizationContent.json');

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MEMBER_STATUSES = ['active', 'invited', 'pending'];
const ASSIGNABLE_MEMBER_ROLES = ['admin', 'moderator', 'member'];
const OFFICIAL_POST_SCOPES = ['platform', 'organization'];
const OFFICIAL_POST_ORG_TYPES = ['party', 'institution'];
const CLAIM_STATUSES = ['pending', 'approved', 'rejected'];
const ORG_CONTENT_VISIBILITIES = organizationContentConfig.visibilities;
const ORG_SUGGESTION_TYPES = organizationContentConfig.suggestionTypes;

const ORGANIZATION_BASE_INCLUDE = [
  {
    model: User,
    as: 'createdBy',
    attributes: ['id', 'username', 'avatar'],
  },
  {
    model: Location,
    as: 'location',
    attributes: ['id', 'name', 'slug'],
    required: false,
  },
  {
    model: Organization,
    as: 'parent',
    attributes: ['id', 'name', 'slug'],
    required: false,
  },
];

function parsePagination(query = {}) {
  const page = Math.max(DEFAULT_PAGE, parseInt(query.page, 10) || DEFAULT_PAGE);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(query.limit, 10) || DEFAULT_LIMIT));
  return { page, limit, offset: (page - 1) * limit };
}

function parseOptionalBoolean(value) {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
  }
  return null;
}

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseOptionalCoordinate(value, min, max, fieldName) {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return { error: `${fieldName} must be a number between ${min} and ${max}.` };
  }
  return { value: parsed };
}

function normalizeOptionalPlainText(value, fieldName, maxLength) {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string') {
    return { error: `${fieldName} must be a string.` };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { value: null };
  }
  if (trimmed.length > maxLength) {
    return { error: `${fieldName} must be ${maxLength} characters or fewer.` };
  }
  return { value: trimmed };
}

function paginationPayload(count, page, limit) {
  return {
    currentPage: page,
    totalPages: Math.max(1, Math.ceil(count / limit)),
    totalItems: count,
    itemsPerPage: limit,
  };
}

async function requireOrganizationById(organizationId, attributes = ['id', 'isPublic']) {
  return Organization.findByPk(organizationId, { attributes });
}

async function hasOrganizationManageAccess(organizationId, user) {
  if (!user) return false;
  return isOrgAdmin(organizationId, user.id, user.role);
}

async function createsHierarchyCycle(organizationId, parentId, maxDepth = 5) {
  let currentParentId = parentId;
  let depth = 0;

  while (currentParentId && depth < maxDepth) {
    if (currentParentId === organizationId) {
      return true;
    }

    const parent = await Organization.findByPk(currentParentId, {
      attributes: ['id', 'parentId'],
    });
    if (!parent) {
      break;
    }

    currentParentId = parent.parentId;
    depth += 1;
  }

  return false;
}

function mapOrgVisibilityToDb(value) {
  if (value !== 'public' && value !== 'members_only') {
    console.warn(`organizationController: unexpected org visibility value received: ${String(value)}`);
  }
  return value === 'public' ? 'public' : 'private';
}

function mapDbVisibilityToOrg(value) {
  if (value !== 'public' && value !== 'private') {
    console.warn(`organizationController: unexpected db visibility value received: ${String(value)}`);
  }
  if (value === 'public') {
    return 'public';
  }
  return 'members_only';
}

const pollPlace = { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug'] };

async function orgPollRules(body) {
  const voteRestriction = body.localAudience ? 'locals_only' : 'authenticated';
  const rules = pollAudience.settings(body, voteRestriction);
  if (rules.error) return rules;
  if (!rules.localAudience) return { voteRestriction };
  const locationId = body.locationId;
  if (!Number.isSafeInteger(locationId) || !await Location.findByPk(locationId)) {
    return { error: 'Επιλέξτε περιοχή για την τοπική ψηφοφορία.' };
  }
  return { voteRestriction, locationId, ...rules };
}

async function createScopedPoll(values, transaction) {
  const poll = await Poll.create(values, { transaction });
  if (poll.locationId) {
    await LocationLink.create({ location_id: poll.locationId, entity_id: poll.id, entity_type: 'poll' }, { transaction });
  }
  return poll;
}

function serializeOrgPoll(poll, viewer) {
  const data = sanitizePoll(poll, viewer);
  if (Array.isArray(data.options)) {
    data.options = data.options.map((option) => ({
      ...option,
      voteCount: option.votes ? option.votes.length : (option.voteCount || 0),
      votes: undefined,
    }));
    data.totalVotes = data.options.reduce((sum, option) => sum + (option.voteCount || 0), 0);
  }
  return {
    ...data,
    visibility: mapDbVisibilityToOrg(data.visibility),
  };
}

function serializeOrgSuggestion(suggestion, viewer = null) {
  const data = suggestion.toJSON ? suggestion.toJSON() : suggestion;
  if (shouldHideSuggestionAuthor(data, viewer)) {
    data.author = null;
    delete data.authorId;
  }
  return {
    ...data,
    visibility: mapDbVisibilityToOrg(data.visibility),
  };
}

function mapOfficialPostItem(item, contentType, viewer = null) {
  const data = item.toJSON ? item.toJSON() : item;
  let author = contentType === 'poll' ? data.creator : data.author;
  if ((contentType === 'poll' && shouldHideCreator(data, viewer)) ||
    (contentType === 'suggestion' && shouldHideSuggestionAuthor(data, viewer))) {
    author = null;
  }
  return {
    id: data.id,
    contentType,
    ...(contentType === 'poll' && data.localAudience && {
      location: data.location, localAudience: data.localAudience, requireModeratorVerification: data.requireModeratorVerification,
    }),
    organizationId: data.organizationId,
    title: data.title,
    body: contentType === 'poll' ? data.description : data.body,
    visibility: mapDbVisibilityToOrg(data.visibility),
    isOfficialPost: Boolean(data.isOfficialPost),
    officialPostScope: data.officialPostScope || null,
    createdAt: data.createdAt,
    organization: data.organization || null,
    author: author
      ? {
        id: author.id,
        username: author.username,
        avatar: author.avatar || null,
        avatarColor: author.avatarColor || null,
      }
      : null,
  };
}

const organizationController = {
  getOrganizations: async (req, res) => {
    try {
      const {
        type,
        search,
        locationId,
        parentId,
      } = req.query;
      const { page, limit, offset } = parsePagination(req.query);

      const where = {
        ...organizationService.buildSearchWhere(search),
      };
      const andConditions = [];

      if (type) {
        if (!organizationService.ORGANIZATION_TYPES.includes(type)) {
          return res.status(400).json({ success: false, message: 'Invalid organization type.' });
        }
        where.type = type;
      }
      const country = await countryCondition(req.query.countryCode, true);
      if (country) andConditions.push({ [Op.or]: [{ type: { [Op.ne]: 'party' } }, country] });
      if (req.query.excludeParties === 'true') andConditions.push({ type: { [Op.ne]: 'party' } });
      if (req.query.publicOnly === 'true') where.isPublic = true;

      const verifiedFilter = parseOptionalBoolean(req.query.isVerified ?? req.query.verified);
      if (verifiedFilter === null) {
        return res.status(400).json({ success: false, message: 'isVerified must be a boolean.' });
      }
      if (verifiedFilter !== undefined) {
        where.isVerified = verifiedFilter;
      }

      const hasLocationFilter = parseOptionalBoolean(req.query.hasLocation);
      if (hasLocationFilter === null) {
        return res.status(400).json({ success: false, message: 'hasLocation must be a boolean.' });
      }
      if (hasLocationFilter === true) {
        where.locationId = { [Op.ne]: null };
      } else if (hasLocationFilter === false) {
        where.locationId = null;
      }

      if (locationId !== undefined) {
        const parsedLocationId = parsePositiveInt(locationId);
        if (!parsedLocationId) {
          return res.status(400).json({ success: false, message: 'locationId must be a positive integer.' });
        }
        where.locationId = parsedLocationId;
      }

      if (parentId !== undefined) {
        if (parentId === 'null' || parentId === '') {
          where.parentId = null;
        } else {
          const parsedParentId = parsePositiveInt(parentId);
          if (!parsedParentId) {
            return res.status(400).json({ success: false, message: 'parentId must be a positive integer or null.' });
          }
          where.parentId = parsedParentId;
        }
      }

      const hasOfficialPostsFilter = parseOptionalBoolean(req.query.hasOfficialPosts);
      if (hasOfficialPostsFilter === null) {
        return res.status(400).json({ success: false, message: 'hasOfficialPosts must be a boolean.' });
      }
      if (hasOfficialPostsFilter !== undefined) {
        const officialPostsExists = `(
          EXISTS (
            SELECT 1 FROM "Polls"
            WHERE "Polls"."organizationId" = "Organization"."id"
            AND "Polls"."isOfficialPost" = true
          )
          OR EXISTS (
            SELECT 1 FROM "Suggestions"
            WHERE "Suggestions"."organizationId" = "Organization"."id"
            AND "Suggestions"."isOfficialPost" = true
          )
        )`;
        andConditions.push(sequelize.literal(hasOfficialPostsFilter ? officialPostsExists : `NOT ${officialPostsExists}`));
      }

      const hasChildrenFilter = parseOptionalBoolean(req.query.hasChildren);
      if (hasChildrenFilter === null) {
        return res.status(400).json({ success: false, message: 'hasChildren must be a boolean.' });
      }
      if (hasChildrenFilter !== undefined) {
        const childrenExists = `EXISTS (
          SELECT 1 FROM "Organizations" AS "ChildOrganizations"
          WHERE "ChildOrganizations"."parentId" = "Organization"."id"
        )`;
        andConditions.push(sequelize.literal(hasChildrenFilter ? childrenExists : `NOT ${childrenExists}`));
      }

      if (andConditions.length > 0) {
        where[Op.and] = [...(where[Op.and] || []), ...andConditions];
      }

      const { count, rows } = await Organization.findAndCountAll({
        where,
        include: ORGANIZATION_BASE_INCLUDE,
        order: [['createdAt', 'DESC']],
        limit,
        offset,
      });

      if (type === 'party' && req.query.positionStats === 'true') {
        const ids = rows.filter(row => row.isPublic).map(row => row.id);
        if (ids.length) {
          const [totals] = await sequelize.query(`
            SELECT p."organizationId", COUNT(DISTINCT p.id) AS positions,
              COUNT(CASE WHEN v.value = 1 THEN 1 END) AS support, COUNT(CASE WHEN v.value = -1 THEN 1 END) AS oppose,
              MAX(CASE WHEN r.attribution IN ('sourced', 'official') THEN r."reviewedAt" END) AS "latestSourceReviewAt"
            FROM "OrganizationPositions" p JOIN "PositionRevisions" r ON r."positionId" = p.id AND r.status = 'published'
            LEFT JOIN "PositionVotes" v ON v."revisionId" = r.id
            WHERE p."organizationId" IN (:ids) AND p.status = 'active' GROUP BY p."organizationId"`, { replacements: { ids } });
          const byOrg = new Map(totals.map(row => [row.organizationId, row]));
          for (const row of rows.filter(row => row.isPublic)) {
            const stats = byOrg.get(row.id);
            row.setDataValue('positionStats', {
              positions: Number(stats?.positions || 0),
              support: Number(stats?.support || 0),
              oppose: Number(stats?.oppose || 0),
              latestSourceReviewAt: stats?.latestSourceReviewAt ?? null,
            });
          }
        }
      }

      return res.status(200).json({
        success: true,
        data: {
          organizations: rows,
          pagination: {
            currentPage: page,
            totalPages: Math.max(1, Math.ceil(count / limit)),
            totalItems: count,
            itemsPerPage: limit,
          },
        },
      });
    } catch (error) {
      logFailure('organizationController.getOrganizations error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organizations.' });
    }
  },

  getOrganizationBySlug: async (req, res) => {
    try {
      const { slug } = req.params;
      const organization = await Organization.findOne({
        where: { [Op.or]: [{ slug }, { legacySlug: slug }] },
        include: ORGANIZATION_BASE_INCLUDE,
      });

      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      if (organization.type === 'party' && req.user) {
        res.set('Cache-Control', 'private, no-store');
        const [representative, claim] = await Promise.all([
          isRepresentative(organization, req.user.id),
          OrganizationClaimRequest.findOne({
            where: { organizationId: organization.id, userId: req.user.id },
            attributes: ['status'], order: [['id', 'DESC']],
          }),
        ]);
        organization.setDataValue('partyAccess', { representative, claimStatus: claim?.status || null });
      }
      return res.status(200).json({ success: true, data: { organization } });
    } catch (error) {
      logFailure('organizationController.getOrganizationBySlug error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization.' });
    }
  },

  getChildren: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'name', 'slug']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const children = await Organization.findAll({
        where: { parentId: organizationId },
        include: ORGANIZATION_BASE_INCLUDE,
        order: [['name', 'ASC']],
      });

      return res.status(200).json({ success: true, data: { organizations: children } });
    } catch (error) {
      logFailure('organizationController.getChildren error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization children.' });
    }
  },

  setParent: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'parentId']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const hasParentId = req.body && Object.prototype.hasOwnProperty.call(req.body, 'parentId');
      if (!hasParentId) {
        return res.status(400).json({ success: false, message: 'parentId must be an integer or null.' });
      }

      const rawParentId = req.body.parentId;
      let nextParentId = null;
      if (rawParentId !== null) {
        nextParentId = parsePositiveInt(rawParentId);
        if (!nextParentId) {
          return res.status(400).json({ success: false, message: 'parentId must be an integer or null.' });
        }

        if (nextParentId === organization.id) {
          return res.status(400).json({ success: false, message: 'Parent hierarchy cycle detected.' });
        }

        const parentOrganization = await requireOrganizationById(nextParentId, ['id', 'parentId']);
        if (!parentOrganization) {
          return res.status(404).json({ success: false, message: 'Parent organization not found.' });
        }

        const cycleDetected = await createsHierarchyCycle(organization.id, nextParentId, 5);
        if (cycleDetected) {
          return res.status(400).json({ success: false, message: 'Parent hierarchy cycle detected.' });
        }
      }

      await organization.update({ parentId: nextParentId });
      const updatedOrganization = await Organization.findByPk(organization.id, {
        include: ORGANIZATION_BASE_INCLUDE,
      });

      return res.status(200).json({ success: true, data: { organization: updatedOrganization } });
    } catch (error) {
      logFailure('organizationController.setParent error:', error);
      return res.status(500).json({ success: false, message: 'Failed to update organization parent.' });
    }
  },

  createOrganization: async (req, res) => {
    const transaction = await sequelize.transaction();

    try {
      const {
        name,
        type,
        description,
        logo,
        website,
        contactEmail,
        address,
        latitude,
        longitude,
        locationId,
        isPublic,
        isVerified,
      } = req.body || {};

      if (!name || typeof name !== 'string' || !name.trim()) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'Name is required.' });
      }

      if (!organizationService.ORGANIZATION_TYPES.includes(type)) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'Invalid organization type.' });
      }

      const addressResult = normalizeOptionalPlainText(address, 'Address', 500);
      if (addressResult.error) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: addressResult.error });
      }
      const latitudeResult = parseOptionalCoordinate(latitude, -90, 90, 'Latitude');
      if (latitudeResult.error) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: latitudeResult.error });
      }
      const longitudeResult = parseOptionalCoordinate(longitude, -180, 180, 'Longitude');
      if (longitudeResult.error) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: longitudeResult.error });
      }
      if ((latitudeResult.value === null) !== (longitudeResult.value === null)) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'Latitude and longitude must be provided together.' });
      }

      let parsedLocationId = null;
      if (locationId !== undefined && locationId !== null && locationId !== '') {
        parsedLocationId = parsePositiveInt(locationId);
        if (!parsedLocationId) {
          await transaction.rollback();
          return res.status(400).json({ success: false, message: 'locationId must be a positive integer.' });
        }
        const location = await Location.findByPk(parsedLocationId, { attributes: ['id'], transaction });
        if (!location) {
          await transaction.rollback();
          return res.status(404).json({ success: false, message: 'Location not found.' });
        }
      }

      const baseName = name.trim();
      const slug = await organizationService.generateSlug(baseName);

      const parsedIsPublic = parseOptionalBoolean(isPublic);
      if (parsedIsPublic === null) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'isPublic must be a boolean.' });
      }

      const parsedIsVerified = parseOptionalBoolean(isVerified);
      if (parsedIsVerified === null) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'isVerified must be a boolean.' });
      }
      if (parsedIsVerified === true && req.user.role !== 'admin') {
        await transaction.rollback();
        return res.status(403).json({ success: false, message: 'Only admins can mark organizations as verified.' });
      }

      const organization = await Organization.create({
        name: baseName,
        slug,
        type,
        description: description || null,
        logo: logo || null,
        website: website || null,
        contactEmail: contactEmail || null,
        address: addressResult.value,
        latitude: latitudeResult.value,
        longitude: longitudeResult.value,
        locationId: parsedLocationId,
        countryCode: type === 'party' && ['GR', 'CY', 'RO'].includes(req.body.countryCode) ? req.body.countryCode : null,
        isPublic: parsedIsPublic ?? true,
        isVerified: parsedIsVerified ?? false,
        createdByUserId: req.user.id,
      }, { transaction });

      await OrganizationMember.create({
        organizationId: organization.id,
        userId: req.user.id,
        role: 'owner',
        status: 'active',
      }, { transaction });

      await transaction.commit();

      const createdOrganization = await Organization.findByPk(organization.id, {
        include: ORGANIZATION_BASE_INCLUDE,
      });

      return res.status(201).json({ success: true, data: { organization: createdOrganization } });
    } catch (error) {
      await transaction.rollback();
      logFailure('organizationController.createOrganization error:', error);
      return res.status(500).json({ success: false, message: 'Failed to create organization.' });
    }
  },

  updateOrganization: async (req, res) => {
    try {
      const organization = await Organization.findByPk(req.params.id);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const unverifiedCreator = organization.type === 'party' && !organization.isVerified
        && organization.createdByUserId === req.user.id
        && await OrganizationMember.findOne({
          where: { organizationId: organization.id, userId: req.user.id, role: 'owner', status: 'active', partyClaimId: null },
          attributes: ['id'],
        });
      const canManage = unverifiedCreator || await hasOrganizationManageAccess(organization.id, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to update this organization.' });
      }

      const updates = {};
      const allowedFields = ['description', 'logo', 'website', 'contactEmail'];
      if (!['admin', 'moderator'].includes(req.user.role) && (organization.type === 'party' || req.body.type === 'party')) {
        const permitted = [...allowedFields, 'address'];
        if (req.body.type === organization.type) permitted.push('type');
        if (Object.keys(req.body).some(field => !permitted.includes(field))) {
          return res.status(403).json({ success: false, message: 'Party identity and visibility are managed by platform staff.' });
        }
        for (const field of allowedFields) {
          if (req.body[field] === undefined) continue;
          const max = field === 'description' ? 20000 : field === 'contactEmail' ? 255 : 500;
          const parsed = normalizeOptionalPlainText(req.body[field], field, max);
          if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
          let result = parsed;
          if (parsed.value && field === 'contactEmail') result = normalizeEmail(parsed.value);
          if (parsed.value && (field === 'website' || field === 'logo')) {
            const localLogo = field === 'logo' && parsed.value.startsWith('/') && !parsed.value.startsWith('//') && !parsed.value.includes('\\');
            result = normalizePublicHttpUrl(parsed.value, field, localLogo);
          }
          if (result.error) return res.status(400).json({ success: false, message: result.error });
          updates[field] = result.value;
        }
      } else {
        for (const field of allowedFields) {
          if (req.body[field] !== undefined) updates[field] = req.body[field] || null;
        }
      }

      if (req.body.address !== undefined) {
        const addressResult = normalizeOptionalPlainText(req.body.address, 'Address', 500);
        if (addressResult.error) {
          return res.status(400).json({ success: false, message: addressResult.error });
        }
        updates.address = addressResult.value;
      }

      if (req.body.countryCode !== undefined && (req.body.type || organization.type) === 'party') {
        if (![null, '', 'GR', 'CY', 'RO'].includes(req.body.countryCode)) {
          return res.status(400).json({ success: false, message: 'Invalid party country.' });
        }
        updates.countryCode = req.body.countryCode || null;
      }
      if (req.body.locationId !== undefined) {
        let parsedLocationId = null;
        if (req.body.locationId !== null && req.body.locationId !== '') {
          parsedLocationId = parsePositiveInt(req.body.locationId);
          if (!parsedLocationId) {
            return res.status(400).json({ success: false, message: 'locationId must be a positive integer.' });
          }
          const location = await Location.findByPk(parsedLocationId, { attributes: ['id'] });
          if (!location) {
            return res.status(404).json({ success: false, message: 'Location not found.' });
          }
        }
        updates.locationId = parsedLocationId;
      }

      if (req.body.latitude !== undefined || req.body.longitude !== undefined) {
        const latitudeResult = parseOptionalCoordinate(
          req.body.latitude !== undefined ? req.body.latitude : organization.latitude,
          -90,
          90,
          'Latitude'
        );
        if (latitudeResult.error) {
          return res.status(400).json({ success: false, message: latitudeResult.error });
        }
        const longitudeResult = parseOptionalCoordinate(
          req.body.longitude !== undefined ? req.body.longitude : organization.longitude,
          -180,
          180,
          'Longitude'
        );
        if (longitudeResult.error) {
          return res.status(400).json({ success: false, message: longitudeResult.error });
        }
        if ((latitudeResult.value === null) !== (longitudeResult.value === null)) {
          return res.status(400).json({ success: false, message: 'Latitude and longitude must be provided together.' });
        }
        updates.latitude = latitudeResult.value;
        updates.longitude = longitudeResult.value;
      }

      if (req.body.type !== undefined) {
        if (!organizationService.ORGANIZATION_TYPES.includes(req.body.type)) {
          return res.status(400).json({ success: false, message: 'Invalid organization type.' });
        }
        updates.type = req.body.type;
      }

      if (req.body.name !== undefined) {
        if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
          return res.status(400).json({ success: false, message: 'Name must be a non-empty string.' });
        }
        updates.name = req.body.name.trim();
      }

      if (req.body.isPublic !== undefined) {
        const parsed = parseOptionalBoolean(req.body.isPublic);
        if (parsed === null) {
          return res.status(400).json({ success: false, message: 'isPublic must be a boolean.' });
        }
        updates.isPublic = parsed;
      }

      if (req.body.isVerified !== undefined) {
        if (req.user.role !== 'admin') {
          return res.status(403).json({ success: false, message: 'Only admins can update verification status.' });
        }
        const parsed = parseOptionalBoolean(req.body.isVerified);
        if (parsed === null) {
          return res.status(400).json({ success: false, message: 'isVerified must be a boolean.' });
        }
        updates.isVerified = parsed;
      }

      await organization.update(updates);

      const updatedOrganization = await Organization.findByPk(organization.id, {
        include: ORGANIZATION_BASE_INCLUDE,
      });

      return res.status(200).json({ success: true, data: { organization: updatedOrganization } });
    } catch (error) {
      logFailure('organizationController.updateOrganization error:', error);
      return res.status(500).json({ success: false, message: 'Failed to update organization.' });
    }
  },

  deleteOrganization: async (req, res) => {
    try {
      const organization = await Organization.findByPk(req.params.id, { attributes: ['id'] });
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      await organization.destroy();
      return res.status(200).json({ success: true, data: { deleted: true } });
    } catch (error) {
      logFailure('organizationController.deleteOrganization error:', error);
      return res.status(500).json({ success: false, message: 'Failed to delete organization.' });
    }
  },

  submitClaim: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'name', 'slug', 'type', 'isVerified']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const claimant = await User.findOne({
        where: { id: req.user.id, claimStatus: null },
        attributes: ['id'],
      });
      if (!claimant) {
        return res.status(403).json({ success: false, message: 'Only registered user accounts can claim organizations.' });
      }

      const existingMembership = await OrganizationMember.findOne({
        where: {
          organizationId,
          userId: req.user.id,
          status: 'active',
          role: { [Op.in]: ['owner', 'admin'] },
        },
      });
      if (existingMembership && (organization.type !== 'party' || (organization.isVerified && existingMembership.partyClaimId))) {
        return res.status(409).json({ success: false, message: 'You already manage this organization.' });
      }

      const pendingClaim = await OrganizationClaimRequest.findOne({
        where: {
          organizationId,
          userId: req.user.id,
          status: 'pending',
        },
      });
      if (pendingClaim) {
        return res.status(409).json({ success: false, message: 'You already have a pending claim for this organization.' });
      }

      const supportingStatementResult = normalizeRequiredText(req.body?.supportingStatement, 'Supporting statement', 20, 10000);
      if (supportingStatementResult.error) {
        return res.status(400).json({ success: false, message: supportingStatementResult.error });
      }

      const roleTitleResult = normalizeOptionalText(req.body?.roleTitle, 'Role title', undefined, 120);
      if (roleTitleResult.error) {
        return res.status(400).json({ success: false, message: roleTitleResult.error });
      }

      const contactEmailResult = normalizeOptionalText(req.body?.contactEmail, 'Contact email', undefined, 255);
      if (contactEmailResult.error) {
        return res.status(400).json({ success: false, message: contactEmailResult.error });
      }

      const websiteResult = normalizeOptionalText(req.body?.website, 'Website', undefined, 500);
      if (websiteResult.error) {
        return res.status(400).json({ success: false, message: websiteResult.error });
      }

      if (organization.type === 'party' && (!roleTitleResult.value || normalizeEmail(contactEmailResult.value).error)) {
        return res.status(400).json({ success: false, message: 'Provide your party role and a valid official contact email.' });
      }
      const proof = normalizePublicHttpUrl(websiteResult.value, 'Website', false);
      if (proof.error) return res.status(400).json({ success: false, message: proof.error });
      const claim = await OrganizationClaimRequest.create({
        organizationId,
        userId: req.user.id,
        roleTitle: roleTitleResult.value ?? null,
        contactEmail: contactEmailResult.value ?? null,
        website: websiteResult.value ?? null,
        supportingStatement: supportingStatementResult.value,
      });

      return res.status(201).json({ success: true, data: { claim } });
    } catch (error) {
      logFailure('organizationController.submitClaim error:', error);
      return res.status(500).json({ success: false, message: 'Failed to submit organization claim.' });
    }
  },

  getPendingClaims: async (req, res) => {
    try {
      const { page, limit, offset } = parsePagination(req.query);
      const status = req.query.status || 'pending';
      if (!CLAIM_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid claim status.' });
      }

      const { count, rows } = await OrganizationClaimRequest.findAndCountAll({
        where: { status },
        include: [
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified'],
          },
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'email', 'avatar', 'avatarColor'],
          },
          {
            model: User,
            as: 'reviewedBy',
            attributes: ['id', 'username'],
          },
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset,
      });

      return res.status(200).json({
        success: true,
        data: {
          claims: rows,
          pagination: paginationPayload(count, page, limit),
        },
      });
    } catch (error) {
      logFailure('organizationController.getPendingClaims error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization claims.' });
    }
  },

  approveClaim: async (req, res) => {
    const transaction = await sequelize.transaction();

    try {
      const claimId = parsePositiveInt(req.params.claimId);
      if (!claimId) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'Invalid claim id.' });
      }

      const claim = await OrganizationClaimRequest.findByPk(claimId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!claim) {
        await transaction.rollback();
        return res.status(404).json({ success: false, message: 'Organization claim not found.' });
      }
      if (claim.status !== 'pending') {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: 'Only pending claims can be approved.' });
      }

      const organization = await Organization.findByPk(claim.organizationId, { transaction });
      const claimant = await User.findOne({
        where: { id: claim.userId, claimStatus: null },
        attributes: ['id'],
        transaction,
      });
      if (!organization || !claimant) {
        await transaction.rollback();
        return res.status(404).json({ success: false, message: 'Claim organization or user not found.' });
      }

      const party = organization.type === 'party';
      if (party && (claim.userId === req.user.id || req.body?.authorityConfirmed !== true)) {
        await transaction.rollback();
        return res.status(403).json({ success: false, message: 'A different reviewer must verify the party mandate independently.' });
      }
      await organization.update({ isVerified: true }, { transaction });

      const [membership] = await OrganizationMember.findOrCreate({
        where: {
          organizationId: claim.organizationId,
          userId: claim.userId,
        },
        defaults: {
          organizationId: claim.organizationId,
          userId: claim.userId,
          role: 'admin',
          status: 'active',
          invitedByUserId: req.user.id,
        },
        transaction,
      });

      if (party || membership.role !== 'owner' || membership.status !== 'active') {
        await membership.update({
          ...(party ? { partyClaimId: claim.id } : {}),
          role: membership.role === 'owner' ? 'owner' : 'admin',
          status: 'active',
          invitedByUserId: membership.invitedByUserId || req.user.id,
        }, { transaction });
      }

      await claim.update({
        status: 'approved',
        reviewedByUserId: req.user.id,
        reviewedAt: new Date(),
        reviewNotes: req.body?.reviewNotes || null,
      }, { transaction });

      await transaction.commit();

      const updatedClaim = await OrganizationClaimRequest.findByPk(claim.id, {
        include: [
          { model: Organization, as: 'organization', attributes: ['id', 'name', 'slug', 'type', 'isVerified'] },
          { model: User, as: 'user', attributes: ['id', 'username', 'email'] },
        ],
      });

      return res.status(200).json({ success: true, data: { claim: updatedClaim } });
    } catch (error) {
      await transaction.rollback();
      logFailure('organizationController.approveClaim error:', error);
      return res.status(500).json({ success: false, message: 'Failed to approve organization claim.' });
    }
  },

  rejectClaim: async (req, res) => {
    try {
      const claimId = parsePositiveInt(req.params.claimId);
      if (!claimId) {
        return res.status(400).json({ success: false, message: 'Invalid claim id.' });
      }

      const claim = await OrganizationClaimRequest.findByPk(claimId);
      if (!claim) {
        return res.status(404).json({ success: false, message: 'Organization claim not found.' });
      }
      if (claim.status !== 'pending') {
        return res.status(400).json({ success: false, message: 'Only pending claims can be rejected.' });
      }

      const reviewNotesResult = normalizeOptionalText(req.body?.reviewNotes || req.body?.reason, 'Review notes', undefined, 10000);
      if (reviewNotesResult.error) {
        return res.status(400).json({ success: false, message: reviewNotesResult.error });
      }

      const [rejected] = await OrganizationClaimRequest.update({
        status: 'rejected',
        reviewedByUserId: req.user.id,
        reviewedAt: new Date(),
        reviewNotes: reviewNotesResult.value ?? null,
      }, { where: { id: claim.id, status: 'pending' } });
      if (!rejected) return res.status(409).json({ success: false, message: 'Claim already reviewed.' });

      const updatedClaim = await OrganizationClaimRequest.findByPk(claim.id, {
        include: [
          { model: Organization, as: 'organization', attributes: ['id', 'name', 'slug', 'type', 'isVerified'] },
          { model: User, as: 'user', attributes: ['id', 'username', 'email'] },
        ],
      });

      return res.status(200).json({ success: true, data: { claim: updatedClaim } });
    } catch (error) {
      logFailure('organizationController.rejectClaim error:', error);
      return res.status(500).json({ success: false, message: 'Failed to reject organization claim.' });
    }
  },

  revokeRepresentative: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const userId = parsePositiveInt(req.params.userId);
      if (!organizationId || !userId) return res.status(400).json({ success: false, message: 'Invalid party or user.' });
      const [changed] = await OrganizationMember.update({ partyClaimId: null }, {
        where: { organizationId, userId, partyClaimId: { [Op.ne]: null } },
      });
      if (!changed) return res.status(404).json({ success: false, message: 'Representative not found.' });
      return res.json({ success: true, data: { revoked: true } });
    } catch (error) {
      logFailure('Unable to revoke representative:', error);
      return res.status(500).json({ success: false, message: 'Unable to revoke representative.' });
    }
  },

  getMembers: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await Organization.findByPk(organizationId, {
        attributes: ['id', 'isPublic'],
      });

      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      if (!organization.isPublic) {
        if (!req.user) {
          return res.status(403).json({ success: false, message: 'This organization\'s members are private.' });
        }

        const userId = req.user.id;
        const privileged = ['admin', 'moderator'].includes(req.user.role);

        if (!privileged) {
          const membership = await OrganizationMember.findOne({
            where: {
              organizationId: organization.id,
              userId,
              status: {
                [Op.in]: MEMBER_STATUSES,
              },
            },
            attributes: ['id'],
          });

          if (!membership) {
            return res.status(403).json({ success: false, message: 'This organization\'s members are private.' });
          }
        }
      }

      const staff = ['admin', 'moderator'].includes(req.user?.role);
      const members = await OrganizationMember.findAll({
        attributes: { exclude: staff ? ['inviteToken'] : ['partyClaimId', 'inviteToken'] },
        where: {
          organizationId: organization.id,
          status: {
            [Op.in]: MEMBER_STATUSES,
          },
        },
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
        ],
        order: [['createdAt', 'ASC']],
      });

      if (staff) {
        res.set('Cache-Control', 'private, no-store');
        for (const member of members) {
          member.setDataValue('partyRepresentative', !!member.partyClaimId);
          member.setDataValue('partyClaimId', undefined);
        }
      }
      return res.status(200).json({ success: true, data: { members } });
    } catch (error) {
      logFailure('organizationController.getMembers error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch members.' });
    }
  },

  joinOrganization: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const existingMembership = await OrganizationMember.findOne({
        where: { organizationId, userId: req.user.id },
      });

      if (existingMembership) {
        return res.status(409).json({ success: false, message: 'You already have a membership for this organization.' });
      }

      const membership = await OrganizationMember.create({
        organizationId,
        userId: req.user.id,
        role: 'member',
        status: organization.isPublic ? 'active' : 'pending',
      });

      return res.status(201).json({ success: true, data: { membership } });
    } catch (error) {
      logFailure('organizationController.joinOrganization error:', error);
      return res.status(500).json({ success: false, message: 'Failed to join organization.' });
    }
  },

  leaveOrganization: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const membership = await OrganizationMember.findOne({
        where: {
          organizationId,
          userId: req.user.id,
        },
      });

      if (!membership) {
        return res.status(404).json({ success: false, message: 'Membership not found.' });
      }

      if (membership.role === 'owner' && membership.status === 'active') {
        return res.status(403).json({ success: false, message: 'Owners cannot leave their organization.' });
      }

      await membership.destroy();
      return res.status(200).json({ success: true, data: { left: true } });
    } catch (error) {
      logFailure('organizationController.leaveOrganization error:', error);
      return res.status(500).json({ success: false, message: 'Failed to leave organization.' });
    }
  },

  inviteMember: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const targetUserId = parsePositiveInt(req.body?.userId);

      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      if (!targetUserId) {
        return res.status(400).json({ success: false, message: 'Valid userId is required.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage members.' });
      }

      const targetUser = await User.findByPk(targetUserId, { attributes: ['id'] });
      if (!targetUser) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      const existingMembership = await OrganizationMember.findOne({
        where: { organizationId, userId: targetUserId },
      });
      if (existingMembership) {
        return res.status(409).json({ success: false, message: 'User already has a membership for this organization.' });
      }

      const membership = await OrganizationMember.create({
        organizationId,
        userId: targetUserId,
        role: 'member',
        status: 'invited',
        inviteToken: randomUUID(),
        invitedByUserId: req.user.id,
      });
      notifyOrgInvite(targetUserId, req.user.id, organization).catch(err => logFailure('Notification error:', err));

      return res.status(201).json({ success: true, data: { membership } });
    } catch (error) {
      logFailure('organizationController.inviteMember error:', error);
      return res.status(500).json({ success: false, message: 'Failed to invite member.' });
    }
  },

  approvePendingMember: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const targetUserId = parsePositiveInt(req.params.userId);

      if (!organizationId || !targetUserId) {
        return res.status(400).json({ success: false, message: 'Invalid organization or user id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'name', 'slug']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage members.' });
      }

      const membership = await OrganizationMember.findOne({
        where: {
          organizationId,
          userId: targetUserId,
          status: 'pending',
        },
      });

      if (!membership) {
        return res.status(404).json({ success: false, message: 'Pending membership not found.' });
      }

      await membership.update({ status: 'active' });
      notifyOrgJoinApproved(targetUserId, organization).catch(err => logFailure('Notification error:', err));
      return res.status(200).json({ success: true, data: { membership } });
    } catch (error) {
      logFailure('organizationController.approvePendingMember error:', error);
      return res.status(500).json({ success: false, message: 'Failed to approve member.' });
    }
  },

  removeMember: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const targetUserId = parsePositiveInt(req.params.userId);

      if (!organizationId || !targetUserId) {
        return res.status(400).json({ success: false, message: 'Invalid organization or user id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'name', 'slug']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage members.' });
      }

      const membership = await OrganizationMember.findOne({
        where: {
          organizationId,
          userId: targetUserId,
        },
      });

      if (!membership) {
        return res.status(404).json({ success: false, message: 'Membership not found.' });
      }

      if (membership.role === 'owner' && membership.status === 'active') {
        return res.status(403).json({ success: false, message: 'Owners cannot be removed.' });
      }

      await membership.destroy();
      notifyOrgMemberRemoved(targetUserId, req.user.id, organization).catch(err => logFailure('Notification error:', err));
      return res.status(200).json({ success: true, data: { removed: true } });
    } catch (error) {
      logFailure('organizationController.removeMember error:', error);
      return res.status(500).json({ success: false, message: 'Failed to remove member.' });
    }
  },

  updateMemberRole: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const targetUserId = parsePositiveInt(req.params.userId);
      const nextRole = req.body?.role;

      if (!organizationId || !targetUserId) {
        return res.status(400).json({ success: false, message: 'Invalid organization or user id.' });
      }

      if (!ASSIGNABLE_MEMBER_ROLES.includes(nextRole)) {
        return res.status(400).json({ success: false, message: 'Invalid role.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage members.' });
      }

      const membership = await OrganizationMember.findOne({
        where: {
          organizationId,
          userId: targetUserId,
        },
      });

      if (!membership) {
        return res.status(404).json({ success: false, message: 'Membership not found.' });
      }

      if (membership.role === 'owner' && membership.status === 'active') {
        return res.status(403).json({ success: false, message: 'Owner role cannot be modified.' });
      }

      await membership.update({ role: nextRole, ...(nextRole !== 'admin' ? { partyClaimId: null } : {}) });
      return res.status(200).json({ success: true, data: { membership } });
    } catch (error) {
      logFailure('organizationController.updateMemberRole error:', error);
      return res.status(500).json({ success: false, message: 'Failed to update member role.' });
    }
  },

  getPendingMembers: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage members.' });
      }

      const members = await OrganizationMember.findAll({
        where: {
          organizationId,
          status: 'pending',
        },
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
        ],
        order: [['createdAt', 'ASC']],
      });

      return res.status(200).json({ success: true, data: { members } });
    } catch (error) {
      logFailure('organizationController.getPendingMembers error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch pending members.' });
    }
  },

  getOrgPolls: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isPublic']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const memberAccess = req.user ? await isActiveMember(organizationId, req.user.id) : false;
      if (!organization.isPublic && !memberAccess) {
        return res.status(403).json({ success: false, message: 'Organization polls are members-only.' });
      }

      const where = { organizationId };
      if (!memberAccess) {
        where.visibility = 'public';
      }

      const { page, limit, offset } = parsePagination(req.query);
      const { count, rows: polls } = await Poll.findAndCountAll({
        where,
        distinct: true,
        include: [
          pollPlace,
          {
            model: User,
            as: 'creator',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
          {
            model: PollOption,
            as: 'options',
            attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
            include: [
              {
                model: PollVote,
                as: 'votes',
                attributes: ['id'],
              },
            ],
          },
        ],
        order: [['createdAt', 'DESC'], [{ model: PollOption, as: 'options' }, 'order', 'ASC']],
        limit,
        offset,
      });

      return res.status(200).json({
        success: true,
        data: {
          polls: polls.map(poll => serializeOrgPoll(poll, req.user)),
          pagination: {
            currentPage: page,
            totalPages: Math.max(1, Math.ceil(count / limit)),
            totalItems: count,
            itemsPerPage: limit,
          },
        },
      });
    } catch (error) {
      logFailure('organizationController.getOrgPolls error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization polls.' });
    }
  },

  createOrgPoll: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const memberAccess = await isActiveMember(organizationId, req.user.id);
      if (!memberAccess) {
        return res.status(403).json({ success: false, message: 'Only active members can create organization polls.' });
      }

      const titleResult = normalizeRequiredText(req.body?.title, 'Title', 5, 200);
      if (titleResult.error) {
        return res.status(400).json({ success: false, message: titleResult.error });
      }

      const visibilityResult = normalizeEnum(
        req.body?.visibility || 'members_only',
        ORG_CONTENT_VISIBILITIES,
        'Visibility'
      );
      if (visibilityResult.error) {
        return res.status(400).json({ success: false, message: visibilityResult.error });
      }

      let deadline = null;
      if (req.body?.deadline) {
        deadline = new Date(req.body.deadline);
        if (Number.isNaN(deadline.getTime())) {
          return res.status(400).json({ success: false, message: 'Deadline must be a valid date.' });
        }
      }

      const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
      const options = rawOptions
        .map((option) => (typeof option === 'string' ? option : option?.text))
        .map((text) => String(text || '').trim())
        .filter(Boolean);

      if (rawOptions.length > 0 && options.length < 2) {
        return res.status(400).json({ success: false, message: 'At least 2 poll options are required when options are provided.' });
      }

      const participation = await orgPollRules(req.body);
      if (participation.error) return res.status(400).json({ success: false, message: participation.error });
      const transaction = await sequelize.transaction();
      let poll;
      try {
        poll = await createScopedPoll({
          ...participation,
          title: titleResult.value,
          description: req.body?.description || null,
          creatorId: req.user.id,
          organizationId,
          visibility: mapOrgVisibilityToDb(visibilityResult.value),
          deadline,
        }, transaction);

        for (let index = 0; index < options.length; index += 1) {
          await PollOption.create({
            pollId: poll.id,
            text: options[index],
            order: index,
          }, { transaction });
        }

        await pollAttachments.syncAttachments(poll.id, req.body.attachments, req.user.id, transaction);
        await transaction.commit();
      } catch (createError) {
        if (!transaction.finished) await transaction.rollback();
        throw createError;
      }

      const createdPoll = await Poll.findByPk(poll.id, {
        include: [
          pollPlace,
          {
            model: User,
            as: 'creator',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
          {
            model: PollOption,
            as: 'options',
            attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
            include: [
              {
                model: PollVote,
                as: 'votes',
                attributes: ['id'],
              },
            ],
          },
        ],
        order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC']],
      });

      return res.status(201).json({
        success: true,
        data: { poll: serializeOrgPoll(createdPoll, req.user) },
      });
    } catch (error) {
      logFailure('organizationController.createOrgPoll error:', error);
      return res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Failed to create organization poll.' });
    }
  },

  getOrgSuggestions: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isPublic']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const memberAccess = req.user ? await isActiveMember(organizationId, req.user.id) : false;
      if (!organization.isPublic && !memberAccess) {
        return res.status(403).json({ success: false, message: 'Organization suggestions are members-only.' });
      }

      const where = { organizationId };
      if (!memberAccess) {
        where.visibility = 'public';
      }

      const { page, limit, offset } = parsePagination(req.query);
      const { count, rows: suggestions } = await Suggestion.findAndCountAll({
        where,
        include: [
          {
            model: User,
            as: 'author',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified'],
          },
          {
            model: Location,
            as: 'location',
            attributes: ['id', 'name', 'slug'],
          },
        ],
        order: [['createdAt', 'DESC']],
        limit,
        offset,
      });

      return res.status(200).json({
        success: true,
        data: {
          suggestions: suggestions.map((item) => serializeOrgSuggestion(item, req.user || null)),
          pagination: {
            currentPage: page,
            totalPages: Math.max(1, Math.ceil(count / limit)),
            totalItems: count,
            itemsPerPage: limit,
          },
        },
      });
    } catch (error) {
      logFailure('organizationController.getOrgSuggestions error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization suggestions.' });
    }
  },

  createOrgSuggestion: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const memberAccess = await isActiveMember(organizationId, req.user.id);
      if (!memberAccess) {
        return res.status(403).json({ success: false, message: 'Only active members can create organization suggestions.' });
      }

      const titleResult = normalizeRequiredText(req.body?.title, 'Title', 5, 200);
      if (titleResult.error) {
        return res.status(400).json({ success: false, message: titleResult.error });
      }

      const bodyResult = normalizeRequiredText(req.body?.body, 'Body', 10, 10000);
      if (bodyResult.error) {
        return res.status(400).json({ success: false, message: bodyResult.error });
      }

      const typeResult = normalizeEnum(req.body?.type || 'idea', ORG_SUGGESTION_TYPES, 'Type');
      if (typeResult.error) {
        return res.status(400).json({ success: false, message: typeResult.error });
      }

      const visibilityResult = normalizeEnum(
        req.body?.visibility || 'members_only',
        ORG_CONTENT_VISIBILITIES,
        'Visibility'
      );
      if (visibilityResult.error) {
        return res.status(400).json({ success: false, message: visibilityResult.error });
      }

      const reportLocation = parsePositiveInt(req.body?.locationId) || null;
      if (!await pollAudience.canReport(req.user.id, { type: typeResult.value, locationId: reportLocation })) {
        return res.status(403).json({ success: false, message: pollAudience.reportError });
      }
      const suggestion = await Suggestion.create({
        title: titleResult.value,
        body: bodyResult.value,
        type: typeResult.value,
        authorId: req.user.id,
        organizationId,
        visibility: mapOrgVisibilityToDb(visibilityResult.value),
        voteRestriction: 'authenticated',
        category: normalizeOptionalText(req.body?.category, 'Category', 1, 100).value,
        locationId: parsePositiveInt(req.body?.locationId) || null,
      });

      return res.status(201).json({
        success: true,
        data: { suggestion: serializeOrgSuggestion(suggestion, req.user || null) },
      });
    } catch (error) {
      logFailure('organizationController.createOrgSuggestion error:', error);
      return res.status(500).json({ success: false, message: 'Failed to create organization suggestion.' });
    }
  },

  getOfficialPosts: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isPublic', 'type']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const memberAccess = req.user ? await isActiveMember(organizationId, req.user.id) : false;
      if (!organization.isPublic && !memberAccess) {
        return res.status(403).json({ success: false, message: 'Organization official posts are members-only.' });
      }

      const where = {
        organizationId,
        isOfficialPost: true,
      };

      if (!memberAccess) {
        where.visibility = 'public';
      }

      const [polls, suggestions] = await Promise.all([
        Poll.findAll({
          where,
          include: [
            pollPlace,
            {
              model: User,
              as: 'creator',
              attributes: ['id', 'username', 'avatar', 'avatarColor'],
            },
            {
              model: Organization,
              as: 'organization',
              attributes: ['id', 'name', 'slug', 'type', 'isVerified'],
            },
          ],
          order: [['createdAt', 'DESC']],
        }),
        Suggestion.findAll({
          where,
          include: [
            {
              model: User,
              as: 'author',
              attributes: ['id', 'username', 'avatar', 'avatarColor'],
            },
            {
              model: Organization,
              as: 'organization',
              attributes: ['id', 'name', 'slug', 'type', 'isVerified'],
            },
          ],
          order: [['createdAt', 'DESC']],
        }),
      ]);

      const officialPosts = [
        ...polls.map((poll) => mapOfficialPostItem(poll, 'poll', req.user)),
        ...suggestions.map((suggestion) => mapOfficialPostItem(suggestion, 'suggestion', req.user || null)),
      ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return res.status(200).json({
        success: true,
        data: { officialPosts },
      });
    } catch (error) {
      logFailure('organizationController.getOfficialPosts error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization official posts.' });
    }
  },

  createOfficialPost: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'type']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      if (!OFFICIAL_POST_ORG_TYPES.includes(organization.type)) {
        return res.status(400).json({ success: false, message: 'Official posts are available only for parties and institutions.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to create official posts.' });
      }

      const contentTypeResult = normalizeEnum(req.body?.contentType, ['poll', 'suggestion'], 'Content type');
      if (contentTypeResult.error) {
        return res.status(400).json({ success: false, message: contentTypeResult.error });
      }

      const scopeResult = normalizeEnum(
        req.body?.officialPostScope || 'platform',
        OFFICIAL_POST_SCOPES,
        'Official post scope'
      );
      if (scopeResult.error) {
        return res.status(400).json({ success: false, message: scopeResult.error });
      }

      const visibilityResult = normalizeEnum(
        req.body?.visibility || 'public',
        ORG_CONTENT_VISIBILITIES,
        'Visibility'
      );
      if (visibilityResult.error) {
        return res.status(400).json({ success: false, message: visibilityResult.error });
      }
      const dbVisibility = mapOrgVisibilityToDb(visibilityResult.value);

      const titleResult = normalizeRequiredText(req.body?.title, 'Title', 5, 200);
      if (titleResult.error) {
        return res.status(400).json({ success: false, message: titleResult.error });
      }

      if (contentTypeResult.value === 'poll') {
        let deadline = null;
        if (req.body?.deadline) {
          deadline = new Date(req.body.deadline);
          if (Number.isNaN(deadline.getTime())) {
            return res.status(400).json({ success: false, message: 'Deadline must be a valid date.' });
          }
        }

        const participation = await orgPollRules(req.body);
        if (participation.error) return res.status(400).json({ success: false, message: participation.error });
        const poll = await sequelize.transaction(transaction => createScopedPoll({
          ...participation,
          title: titleResult.value,
          description: req.body?.body || null,
          creatorId: req.user.id,
          organizationId,
          visibility: dbVisibility,
          deadline,
          isOfficialPost: true,
          officialPostScope: scopeResult.value,
        }, transaction));

        const createdPoll = await Poll.findByPk(poll.id, {
          include: [
            pollPlace,
            {
              model: User,
              as: 'creator',
              attributes: ['id', 'username', 'avatar', 'avatarColor'],
            },
            {
              model: Organization,
              as: 'organization',
              attributes: ['id', 'name', 'slug', 'type', 'isVerified'],
            },
          ],
        });

        return res.status(201).json({
          success: true,
          data: { officialPost: mapOfficialPostItem(createdPoll, 'poll', req.user) },
        });
      }

      const bodyResult = normalizeRequiredText(req.body?.body, 'Body', 10, 10000);
      if (bodyResult.error) {
        return res.status(400).json({ success: false, message: bodyResult.error });
      }

      const typeResult = normalizeEnum(req.body?.type || 'idea', ORG_SUGGESTION_TYPES, 'Type');
      if (typeResult.error) {
        return res.status(400).json({ success: false, message: typeResult.error });
      }

      const suggestion = await Suggestion.create({
        title: titleResult.value,
        body: bodyResult.value,
        type: typeResult.value,
        authorId: req.user.id,
        organizationId,
        visibility: dbVisibility,
        voteRestriction: 'authenticated',
        isOfficialPost: true,
        officialPostScope: scopeResult.value,
      });

      const createdSuggestion = await Suggestion.findByPk(suggestion.id, {
        include: [
          {
            model: User,
            as: 'author',
            attributes: ['id', 'username', 'avatar', 'avatarColor'],
          },
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'isVerified'],
          },
        ],
      });

      return res.status(201).json({
        success: true,
        data: { officialPost: mapOfficialPostItem(createdSuggestion, 'suggestion', req.user || null) },
      });
    } catch (error) {
      logFailure('organizationController.createOfficialPost error:', error);
      return res.status(500).json({ success: false, message: 'Failed to create official post.' });
    }
  },

  getOrgVerificationStatus: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isVerified', 'updatedAt']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      return res.status(200).json({
        success: true,
        data: {
          organizationId: organization.id,
          isVerified: organization.isVerified,
          updatedAt: organization.updatedAt,
        },
      });
    } catch (error) {
      logFailure('organizationController.getOrgVerificationStatus error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch verification status.' });
    }
  },

  setVerified: async (req, res) => {
    try {
      if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Only admins can update verification status.' });
      }

      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      if (req.body?.isVerified === undefined) {
        return res.status(400).json({ success: false, message: 'isVerified must be a boolean.' });
      }

      const parsedIsVerified = parseOptionalBoolean(req.body?.isVerified);
      if (parsedIsVerified === null) {
        return res.status(400).json({ success: false, message: 'isVerified must be a boolean.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isVerified']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      await organization.update({ isVerified: parsedIsVerified });

      return res.status(200).json({
        success: true,
        data: {
          organization: {
            id: organization.id,
            isVerified: organization.isVerified,
          },
        },
      });
    } catch (error) {
      logFailure('organizationController.setVerified error:', error);
      return res.status(500).json({ success: false, message: 'Failed to update verification status.' });
    }
  },

  getAnalytics: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to view analytics.' });
      }

      await organizationService.recordAnalyticsSnapshot(organizationId);

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
      const analytics = await OrganizationAnalytics.findAll({
        where: {
          organizationId,
          date: {
            [Op.gte]: thirtyDaysAgo.toISOString().slice(0, 10),
          },
        },
        order: [['date', 'DESC']],
      });

      return res.status(200).json({ success: true, data: { analytics } });
    } catch (error) {
      logFailure('organizationController.getAnalytics error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization analytics.' });
    }
  },

  // ─── Organization Roles ────────────────────────────────────────────────────

  /**
   * GET /api/organizations/:id/roles
   * Public read. Returns current roles by default; pass ?all=true to include
   * historical (isCurrent=false) roles.
   */
  getRoles: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id', 'isPublic']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const where = { organizationId };
      if (req.query.all !== 'true') {
        where.isCurrent = true;
      }

      const roles = await OrganizationRole.findAll({
        where,
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'avatarColor', 'slug'],
            required: false,
          },
          {
            model: User,
            as: 'personProfile',
            attributes: ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'photo', 'avatar', 'claimStatus'],
            required: false,
          },
        ],
        order: [['sortOrder', 'ASC'], ['createdAt', 'ASC']],
      });

      return res.status(200).json({ success: true, data: { roles } });
    } catch (error) {
      logFailure('organizationController.getRoles error:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch organization roles.' });
    }
  },

  /**
   * POST /api/organizations/:id/roles
   * Create a new role slot. Requires org admin or platform admin/moderator.
   */
  createRole: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Invalid organization id.' });
      }

      const organization = await requireOrganizationById(organizationId, ['id']);
      if (!organization) {
        return res.status(404).json({ success: false, message: 'Organization not found.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage organization roles.' });
      }

      const titleResult = normalizeRequiredText(req.body.title, 'Title', 1, 255);
      if (titleResult.error) {
        return res.status(400).json({ success: false, message: titleResult.error });
      }

      const categoryResult = normalizeOptionalText(req.body.category, 'Category', undefined, 100);
      if (categoryResult.error) {
        return res.status(400).json({ success: false, message: categoryResult.error });
      }

      const descriptionResult = normalizeOptionalText(req.body.description, 'Description');
      if (descriptionResult.error) {
        return res.status(400).json({ success: false, message: descriptionResult.error });
      }

      const rawUserId = req.body.userId != null ? parsePositiveInt(req.body.userId) : undefined;
      const rawPersonId = req.body.personId != null ? parsePositiveInt(req.body.personId) : undefined;

      if (rawUserId !== undefined && rawPersonId !== undefined && rawUserId !== null && rawPersonId !== null) {
        return res.status(400).json({ success: false, message: 'A role cannot be assigned to both a user and a person at the same time.' });
      }

      let userId = null;
      if (rawUserId) {
        const assignedUser = await User.findOne({ where: { id: rawUserId, claimStatus: null }, attributes: ['id'] });
        if (!assignedUser) {
          return res.status(400).json({ success: false, message: 'Assigned user not found or is a person profile.' });
        }
        userId = rawUserId;
      }

      let personId = null;
      if (rawPersonId) {
        const assignedPerson = await User.findOne({ where: { id: rawPersonId, claimStatus: { [Op.ne]: null } }, attributes: ['id'] });
        if (!assignedPerson) {
          return res.status(400).json({ success: false, message: 'Assigned person profile not found.' });
        }
        personId = rawPersonId;
      }

      const sortOrder = req.body.sortOrder != null ? (parseInt(req.body.sortOrder, 10) || 0) : 0;
      const isCurrent = req.body.isCurrent !== undefined ? Boolean(req.body.isCurrent) : true;

      const role = await OrganizationRole.create({
        organizationId,
        title: titleResult.value,
        category: categoryResult.value ?? null,
        description: descriptionResult.value ?? null,
        userId,
        personId,
        sortOrder,
        isCurrent,
      });

      const created = await OrganizationRole.findByPk(role.id, {
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'avatarColor', 'slug'],
            required: false,
          },
          {
            model: User,
            as: 'personProfile',
            attributes: ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'photo', 'avatar', 'claimStatus'],
            required: false,
          },
        ],
      });

      return res.status(201).json({ success: true, data: { role: created } });
    } catch (error) {
      logFailure('organizationController.createRole error:', error);
      return res.status(500).json({ success: false, message: 'Failed to create organization role.' });
    }
  },

  /**
   * PUT /api/organizations/:id/roles/:roleId
   * Update a role. Requires org admin or platform admin/moderator.
   */
  updateRole: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const roleId = parsePositiveInt(req.params.roleId);
      if (!organizationId || !roleId) {
        return res.status(400).json({ success: false, message: 'Invalid organization or role id.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage organization roles.' });
      }

      const role = await OrganizationRole.findOne({ where: { id: roleId, organizationId } });
      if (!role) {
        return res.status(404).json({ success: false, message: 'Role not found.' });
      }

      const updates = {};

      if (req.body.title !== undefined) {
        const titleResult = normalizeRequiredText(req.body.title, 'Title', 1, 255);
        if (titleResult.error) return res.status(400).json({ success: false, message: titleResult.error });
        updates.title = titleResult.value;
      }

      if (req.body.category !== undefined) {
        const categoryResult = normalizeOptionalText(req.body.category, 'Category', undefined, 100);
        if (categoryResult.error) return res.status(400).json({ success: false, message: categoryResult.error });
        updates.category = categoryResult.value ?? null;
      }

      if (req.body.description !== undefined) {
        const descriptionResult = normalizeOptionalText(req.body.description, 'Description');
        if (descriptionResult.error) return res.status(400).json({ success: false, message: descriptionResult.error });
        updates.description = descriptionResult.value ?? null;
      }

      if (req.body.sortOrder !== undefined) {
        updates.sortOrder = parseInt(req.body.sortOrder, 10) || 0;
      }

      if (req.body.isCurrent !== undefined) {
        updates.isCurrent = Boolean(req.body.isCurrent);
      }

      // Handle assignment changes
      const hasUserId = req.body.userId !== undefined;
      const hasPersonId = req.body.personId !== undefined;

      if (hasUserId || hasPersonId) {
        const rawUserId = hasUserId && req.body.userId != null ? parsePositiveInt(req.body.userId) : null;
        const rawPersonId = hasPersonId && req.body.personId != null ? parsePositiveInt(req.body.personId) : null;

        if (rawUserId && rawPersonId) {
          return res.status(400).json({ success: false, message: 'A role cannot be assigned to both a user and a person at the same time.' });
        }

        if (hasUserId) {
          if (rawUserId) {
            const assignedUser = await User.findOne({ where: { id: rawUserId, claimStatus: null }, attributes: ['id'] });
            if (!assignedUser) return res.status(400).json({ success: false, message: 'Assigned user not found or is a person profile.' });
          }
          updates.userId = rawUserId;
          // Clearing a user also clears the person if not explicitly set
          if (!hasPersonId && rawUserId === null) updates.personId = null;
        }

        if (hasPersonId) {
          if (rawPersonId) {
            const assignedPerson = await User.findOne({ where: { id: rawPersonId, claimStatus: { [Op.ne]: null } }, attributes: ['id'] });
            if (!assignedPerson) return res.status(400).json({ success: false, message: 'Assigned person profile not found.' });
          }
          updates.personId = rawPersonId;
          // Clearing a person also clears the user if not explicitly set
          if (!hasUserId && rawPersonId === null) updates.userId = null;
        }
      }

      await role.update(updates);

      const updated = await OrganizationRole.findByPk(role.id, {
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'avatar', 'avatarColor', 'slug'],
            required: false,
          },
          {
            model: User,
            as: 'personProfile',
            attributes: ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'photo', 'avatar', 'claimStatus'],
            required: false,
          },
        ],
      });

      return res.status(200).json({ success: true, data: { role: updated } });
    } catch (error) {
      logFailure('organizationController.updateRole error:', error);
      return res.status(500).json({ success: false, message: 'Failed to update organization role.' });
    }
  },

  /**
   * DELETE /api/organizations/:id/roles/:roleId
   * Delete a role. Requires org admin or platform admin/moderator.
   */
  deleteRole: async (req, res) => {
    try {
      const organizationId = parsePositiveInt(req.params.id);
      const roleId = parsePositiveInt(req.params.roleId);
      if (!organizationId || !roleId) {
        return res.status(400).json({ success: false, message: 'Invalid organization or role id.' });
      }

      const canManage = await hasOrganizationManageAccess(organizationId, req.user);
      if (!canManage) {
        return res.status(403).json({ success: false, message: 'You do not have permission to manage organization roles.' });
      }

      const role = await OrganizationRole.findOne({ where: { id: roleId, organizationId } });
      if (!role) {
        return res.status(404).json({ success: false, message: 'Role not found.' });
      }

      await role.destroy();
      return res.status(200).json({ success: true, data: { deleted: true } });
    } catch (error) {
      logFailure('organizationController.deleteRole error:', error);
      return res.status(500).json({ success: false, message: 'Failed to delete organization role.' });
    }
  },
};

module.exports = organizationController;
