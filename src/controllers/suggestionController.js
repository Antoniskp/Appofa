const { queueLink, auditAdminLinkPublication } = require('../services/linkReview');
const { Op } = require('sequelize');
const { Suggestion, Solution, SuggestionVote, User, Location, Organization, Tag, TaggableItem, sequelize } = require('../models');
const { normalizeRequiredText, normalizeEnum, normalizeBoolean } = require('../utils/validators');
const badgeService = require('../services/badgeService');
const { getAncestorLocationIds, getDescendantLocationIds } = require('../utils/locationUtils');
const { shouldHideSuggestionAuthor } = require('../utils/suggestionAuthorVisibility');
const { syncTags, attachTags } = require('../utils/tagUtils');
const { getRecipients, resolveRecipient, validRecipientKey } = require('../services/suggestionRecipientService');
const { resolvePhotos } = require('../services/suggestionPhotoService');
const { advanceIfSupported } = require('../services/proposalProgressService');
const { progressPublisher } = require('../services/municipalResponsePermissions');

const initiative = require('../services/legislativeInitiative');
const SUGGESTION_TYPES = ['idea', 'problem', 'problem_request', 'location_suggestion', 'legislative_initiative'];
const SUGGESTION_STATUSES = ['open', 'under_review', 'implemented', 'rejected'];
const SUGGESTION_VISIBILITIES = ['public', 'private', 'locals_only'];
const SUGGESTION_VOTE_RESTRICTIONS = ['authenticated', 'locals_only'];
const VOTE_IDENTITY_VISIBILITIES = ['anonymous', 'public'];
const VOTE_VALUES = [-1, 1];
const { issueType: MAP_ISSUE_TYPES } = require('../../config/mapFilters.json');

const requiresLocation = (visibility, voteRestriction) =>
  visibility === 'locals_only' || voteRestriction === 'locals_only';

function parseOptionalCoordinate(value, min, max, label) {
  if (value === undefined || value === null || value === '') {
    return { value: null, provided: false };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return { error: `${label} must be a number between ${min} and ${max}.` };
  }
  return { value: parsed, provided: true };
}

function normalizeMapPin(body, requireLocationId) {
  const latResult = parseOptionalCoordinate(body.mapLat, -90, 90, 'Map latitude');
  if (latResult.error) return { error: latResult.error };

  const lngResult = parseOptionalCoordinate(body.mapLng, -180, 180, 'Map longitude');
  if (lngResult.error) return { error: lngResult.error };

  if (latResult.provided !== lngResult.provided) {
    return { error: 'Map pin requires both latitude and longitude.' };
  }

  const rawIssueType = body.mapIssueType === undefined || body.mapIssueType === null || body.mapIssueType === ''
    ? null
    : String(body.mapIssueType).trim();

  if (!latResult.provided) {
    if (rawIssueType) {
      return { error: 'Map issue type requires a map pin.' };
    }
    return { mapLat: null, mapLng: null, mapIssueType: null, hasPin: false };
  }

  if (!requireLocationId) {
    return { error: 'Location is required for map issue pins.' };
  }

  const mapIssueType = rawIssueType || 'other';
  if (!MAP_ISSUE_TYPES.includes(mapIssueType)) {
    return { error: 'Invalid map issue type.' };
  }

  return {
    mapLat: latResult.value,
    mapLng: lngResult.value,
    mapIssueType,
    hasPin: true
  };
}

/**
 * Compute the aggregate score (sum of vote values) for a given target.
 */
async function computeCounts(targetType, targetId) {
  const [upvotes, downvotes] = await Promise.all([
    SuggestionVote.count({ where: { targetType, targetId, value: 1 } }),
    SuggestionVote.count({ where: { targetType, targetId, value: -1 } }),
  ]);
  return { upvotes, downvotes };
}

/**
 * Get the caller's current vote value for a target (null if no vote).
 */
async function getMyVote(userId, targetType, targetId) {
  if (!userId) return null;
  const vote = await SuggestionVote.findOne({
    where: { userId, targetType, targetId },
    attributes: ['value', 'identityVisibility']
  });
  return vote ? { value: vote.value, identityVisibility: vote.identityVisibility } : null;
}

const serializePublicVoter = (user) => ({
  id: user.id,
  username: user.username,
  avatar: user.avatar,
  avatarColor: user.avatarColor
});

async function getPublicVoters(targetType, targetId) {
  const votes = await SuggestionVote.findAll({
    where: { targetType, targetId, identityVisibility: 'public' },
    attributes: ['value'],
    include: [
      { model: User, as: 'voter', attributes: ['id', 'username', 'avatar', 'avatarColor'], required: true }
    ],
    order: [['updatedAt', 'DESC']],
    limit: 24
  });

  return {
    up: votes.filter((vote) => vote.value === 1).map((vote) => serializePublicVoter(vote.voter)),
    down: votes.filter((vote) => vote.value === -1).map((vote) => serializePublicVoter(vote.voter))
  };
}

async function buildVoteSummary(targetType, targetId, myVote = null) {
  const { upvotes, downvotes } = await computeCounts(targetType, targetId);
  const publicVoters = await getPublicVoters(targetType, targetId);
  return {
    upvotes,
    downvotes,
    score: upvotes - downvotes,
    myVote: myVote?.value ?? null,
    myVoteIdentityVisibility: myVote?.identityVisibility ?? null,
    publicVoters
  };
}

/**
 * Attach upvotes, downvotes, score, and myVote to a plain suggestion/solution object.
 */
async function attachVoteInfo(obj, targetType, userId) {
  if (targetType === 'suggestion' && obj.type === initiative.TYPE) {
    return { ...obj, ...await initiative.supportSummary(obj, userId) };
  }
  const myVote = await getMyVote(userId, targetType, obj.id);
  const summary = await buildVoteSummary(targetType, obj.id, myVote);
  return { ...obj, ...summary };
}

function sanitizeSuggestionAuthor(suggestion, user) {
  const data = suggestion?.toJSON ? suggestion.toJSON() : { ...suggestion };
  if (shouldHideSuggestionAuthor(data, user)) {
    data.author = null;
    delete data.authorId;
  }
  return data;
}

const suggestionController = {
  getRecipients: async (req, res) => {
    try {
      const result = await getRecipients(req.query.locationId);
      if (result.error) return res.status(400).json({ success: false, message: result.error });
      return res.json({ success: true, data: result.data });
    } catch (error) {
      console.error('Get suggestion recipients error:', error.message);
      return res.status(500).json({ success: false, message: 'Error fetching recipients.' });
    }
  },
  /**
   * GET /api/suggestions
   * List suggestions with optional filters and sorting.
   */
  getSuggestions: async (req, res) => {
    try {
      const { type, status, locationId, authorId, sort = 'newest', page = 1, limit = 12, category, search, tag } = req.query;

      const where = {};
      const descendantsOnly = req.query.locationScope === 'descendants';
      const includeLocationTree = req.query.locationScope === 'tree';
      if ((descendantsOnly || includeLocationTree) && (!Number.isSafeInteger(Number(locationId)) || Number(locationId) <= 0)) {
        return res.status(400).json({ success: false, message: 'A location ID is required for descendant suggestions.' });
      }
      if (req.query.recipientKey) {
        if (!validRecipientKey(req.query.recipientKey)) return res.status(400).json({ success: false, message: 'Invalid recipient.' });
        where.recipientKey = req.query.recipientKey;
      }
      if (req.query.addressed === 'true') where.recipientKey = where.recipientKey || { [Op.ne]: null };
      const user = req.user || null;
      if (type && SUGGESTION_TYPES.includes(type)) where.type = type;
      if (status && SUGGESTION_STATUSES.includes(status)) where.status = status;
      if (category) where.category = category;
      if (search) {
        const searchOperator = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
        where[Op.or] = [
          { title: { [searchOperator]: `%${search}%` } },
          { body: { [searchOperator]: `%${search}%` } }
        ];
      }
      if (locationId) {
        const parsedLocationId = parseInt(locationId, 10);
        if (!isNaN(parsedLocationId)) {
          if (descendantsOnly || includeLocationTree) {
            where.locationId = { [Op.in]: await getDescendantLocationIds(parsedLocationId, includeLocationTree) };
          } else {
            where.locationId = parsedLocationId;
          }
        }
      }
      if (authorId) {
        const parsedAuthorId = parseInt(authorId, 10);
        if (!isNaN(parsedAuthorId)) {
          where.authorId = parsedAuthorId;
          if (shouldHideSuggestionAuthor({ hideCreator: true, authorId: parsedAuthorId }, user)) where.hideCreator = false;
        }
      }

      if (!user || descendantsOnly || req.query.publicOnly === 'true') {
        where.visibility = 'public';
      } else if (user.role !== 'admin') {
        const userRecord = await User.findByPk(user.id, { attributes: ['homeLocationId'] });
        const homeLocationId = userRecord?.homeLocationId;
        if (!homeLocationId) {
          where.visibility = { [Op.in]: ['public', 'private'] };
        } else {
          const ancestorIds = await getAncestorLocationIds(homeLocationId, true);
          where[Op.and] = [
            ...(where[Op.and] || []),
            {
              [Op.or]: [
                { visibility: { [Op.in]: ['public', 'private'] } },
                { [Op.and]: [{ visibility: 'locals_only' }, { locationId: { [Op.in]: ancestorIds } }] }
              ]
            }
          ];
        }
      }

      // Filter by tag using TaggableItems
      if (tag) {
        const normalizedTag = String(tag).trim().toLowerCase();
        if (normalizedTag) {
          const tagRecord = await Tag.findOne({ where: { name: normalizedTag } });
          if (!tagRecord) {
            return res.json({
              success: true,
              data: [],
              pagination: { total: 0, page: parseInt(page, 10) || 1, limit: Math.min(50, Math.max(1, parseInt(limit, 10) || 12)), totalPages: 0 }
            });
          }
          const linkedItems = await TaggableItem.findAll({
            where: { tagId: tagRecord.id, entityType: 'suggestion' },
            attributes: ['entityId'],
            raw: true
          });
          const linkedIds = linkedItems.map((i) => i.entityId);
          where.id = { [Op.in]: linkedIds.length > 0 ? linkedIds : [-1] };
        }
      }

      const parsedPage = Math.max(1, parseInt(page, 10) || 1);
      const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
      const offset = (parsedPage - 1) * parsedLimit;

      let order;
      if (type === initiative.TYPE && sort === 'top') {
        order = [[sequelize.literal(`(SELECT COUNT(*) FROM "InitiativeSupports" s
          WHERE s."suggestionId" = "Suggestion"."id" AND s."revision" = "Suggestion"."supportRevision")`), 'DESC'], ['id', 'DESC']];
      } else if (sort === 'newest') {
        order = [['createdAt', 'DESC']];
      } else {
        // For 'top', we sort in memory after score aggregation below
        order = [['createdAt', 'DESC']];
      }

      const { count, rows } = await Suggestion.findAndCountAll({
        where,
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
          {
            model: Organization,
            as: 'organization',
            attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified'],
            required: false
          },
          { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'type', 'code'], required: false }
        ],
        order,
        limit: parsedLimit,
        offset,
        distinct: true
      });

      const userId = req.user?.id;
      const viewer = req.user || null;
      let suggestions = await Promise.all(
        rows.map(async (s) => {
          const plain = sanitizeSuggestionAuthor(s, viewer);
          return attachVoteInfo(plain, 'suggestion', userId);
        })
      );

      if (sort === 'top') {
        suggestions = suggestions.sort((a, b) => b.score - a.score);
      }

      suggestions = await attachTags('suggestion', suggestions);

      return res.json({
        success: true,
        data: suggestions,
        pagination: {
          total: count,
          page: parsedPage,
          limit: parsedLimit,
          totalPages: Math.ceil(count / parsedLimit)
        }
      });
    } catch (error) {
      console.error('Get suggestions error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching suggestions.' });
    }
  },

  /**
   * GET /api/suggestions/:id
   * Get a single suggestion with solutions sorted by score desc.
   */
  getSuggestionById: async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });
      }

      const suggestion = await Suggestion.findByPk(id, {
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
          { model: Location, as: 'location', attributes: ['id', 'name', 'slug', 'population', 'population_override'], required: false },
          {
            model: Solution,
            as: 'solutions',
            include: [
              { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] }
            ]
          }
        ]
      });

      if (!suggestion) {
        return res.status(404).json({ success: false, message: 'Suggestion not found.' });
      }

      if (suggestion.visibility === 'private' && !req.user) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (suggestion.visibility === 'locals_only') {
        if (!req.user) {
          return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        if (req.user.role !== 'admin') {
          const userRecord = await User.findByPk(req.user.id, { attributes: ['homeLocationId'] });
          const homeLocationId = userRecord?.homeLocationId;
          if (!homeLocationId || !suggestion.locationId) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
          }
          const ancestorIds = await getAncestorLocationIds(homeLocationId, true);
          if (!ancestorIds.includes(suggestion.locationId)) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
          }
        }
      }

      const userId = req.user?.id;
      const viewer = req.user || null;
      const plain = sanitizeSuggestionAuthor(suggestion, viewer);
      const withVotes = await attachVoteInfo(plain, 'suggestion', userId);

      // Attach score and myVote to each solution and sort by score desc
      const solutionsWithVotes = await Promise.all(
        (plain.solutions || []).map((sol) => attachVoteInfo(sol, 'solution', userId))
      );
      solutionsWithVotes.sort((a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt));

      const withTags = await attachTags('suggestion', withVotes);

      return res.json({
        success: true,
        data: { ...withTags, solutions: solutionsWithVotes, canPublishProgress: Boolean(await progressPublisher(viewer, suggestion)) }
      });
    } catch (error) {
      console.error('Get suggestion by ID error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching suggestion.' });
    }
  },

  /**
   * POST /api/suggestions
   * Create a new suggestion (auth required).
   */
  createSuggestion: async (req, res) => {
    try {
      const { title, body, type, locationId, category, tags, visibility, voteRestriction, hideCreator } = req.body;

      const titleResult = normalizeRequiredText(title, 'Title', 5, 200);
      if (titleResult.error) return res.status(400).json({ success: false, message: titleResult.error });

      const bodyResult = normalizeRequiredText(body, 'Body', 10, 10000);
      if (bodyResult.error) return res.status(400).json({ success: false, message: bodyResult.error });

      const typeResult = normalizeEnum(type || 'idea', SUGGESTION_TYPES, 'Type');
      if (typeResult.error) return res.status(400).json({ success: false, message: typeResult.error });

      const visibilityResult = normalizeEnum(visibility, SUGGESTION_VISIBILITIES, 'Visibility');
      if (visibilityResult.error) return res.status(400).json({ success: false, message: visibilityResult.error });

      const voteRestrictionResult = normalizeEnum(voteRestriction, SUGGESTION_VOTE_RESTRICTIONS, 'Vote restriction');
      if (voteRestrictionResult.error) return res.status(400).json({ success: false, message: voteRestrictionResult.error });

      const hideCreatorResult = normalizeBoolean(hideCreator, 'hideCreator');
      if (hideCreatorResult.error) return res.status(400).json({ success: false, message: hideCreatorResult.error });

      let parsedLocationId = null;
      if (locationId !== undefined && locationId !== null && locationId !== '') {
        parsedLocationId = parseInt(locationId, 10);
        if (isNaN(parsedLocationId)) {
          return res.status(400).json({ success: false, message: 'Invalid locationId.' });
        }
        const loc = await Location.findByPk(parsedLocationId);
        if (!loc) {
          return res.status(400).json({ success: false, message: 'Location not found.' });
        }
      }

      if (requiresLocation(visibilityResult.value, voteRestrictionResult.value) && !parsedLocationId) {
        return res.status(400).json({ success: false, message: 'Location is required for local-only suggestions.' });
      }

      const mapPinResult = normalizeMapPin(req.body, Boolean(parsedLocationId));
      if (mapPinResult.error) return res.status(400).json({ success: false, message: mapPinResult.error });

      const recipientResult = await resolveRecipient(req.body.recipientKey, parsedLocationId);
      if (recipientResult.error) return res.status(400).json({ success: false, message: recipientResult.error });

      const values = {
        photos: await resolvePhotos(req.body.photos || [], req.user),
        ...recipientResult,
        title: titleResult.value,
        body: bodyResult.value,
        type: typeResult.value,
        locationId: parsedLocationId,
        authorId: req.user.id,
        status: 'open',
        hideCreator: hideCreatorResult.value !== undefined ? hideCreatorResult.value : false,
        visibility: visibilityResult.value || 'public',
        voteRestriction: voteRestrictionResult.value || 'authenticated',
        mapLat: mapPinResult.mapLat,
        mapLng: mapPinResult.mapLng,
        mapIssueType: mapPinResult.mapIssueType,
        ...(category ? { category } : {})
      };
      initiative.prepareInitiative(values, req.body.legislation);
      const submission = { kind: 'suggestion', values, tags };
      if (await queueLink(req.user, submission, res)) return;
      const suggestion = await Suggestion.create(values);

      // Sync tags via unified tag system
      if (Array.isArray(tags) && tags.length > 0) {
        await syncTags('suggestion', suggestion.id, tags);
      }
      auditAdminLinkPublication(req.user, submission, suggestion.id);

      const created = await Suggestion.findByPk(suggestion.id, {
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
          { model: Location, as: 'location', attributes: ['id', 'name', 'slug'], required: false }
        ]
      });

      const createdData = await attachTags('suggestion', {
        ...sanitizeSuggestionAuthor(created, req.user || null),
        ...(created.type === initiative.TYPE ? { supportCount: 0, supported: false } : {}),
        upvotes: 0,
        downvotes: 0,
        score: 0,
        myVote: null
      });

      return res.status(201).json({
        success: true,
        data: createdData,
        message: 'Suggestion created successfully.'
      });
    } catch (error) {
      console.error('Create suggestion error:', error);
      if (error.status === 400) return res.status(400).json({ success: false, message: error.message });
      return res.status(500).json({ success: false, message: 'Error creating suggestion.' });
    }
  },

  /**
   * PATCH /api/suggestions/:id
   * Update suggestion status (owner or admin/moderator).
   */
  updateSuggestion: async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });

      const suggestion = await Suggestion.findByPk(id);
      if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found.' });

      const isOwner = suggestion.authorId === req.user.id;
      const isPrivileged = ['admin', 'moderator'].includes(req.user.role);

      if (!isOwner && !isPrivileged) {
        return res.status(403).json({ success: false, message: 'Forbidden.' });
      }

      const updates = {};
      if (req.body.photos !== undefined) updates.photos = await resolvePhotos(req.body.photos, req.user, suggestion.photos || []);

      if (req.body.title !== undefined) {
        const r = normalizeRequiredText(req.body.title, 'Title', 5, 200);
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.title = r.value;
      }

      if (req.body.body !== undefined) {
        const r = normalizeRequiredText(req.body.body, 'Body', 10, 10000);
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.body = r.value;
      }

      if (req.body.type !== undefined) {
        const r = normalizeEnum(req.body.type, SUGGESTION_TYPES, 'Type');
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.type = r.value;
      }

      if (req.body.status !== undefined) {
        if ((suggestion.progress || suggestion.type === 'problem') && req.body.status !== suggestion.status) {
          return res.status(409).json({ success: false, message: 'Update the proposal timeline to change its status.' });
        }
        const r = normalizeEnum(req.body.status, SUGGESTION_STATUSES, 'Status');
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.status = r.value;
      }

      if (req.body.visibility !== undefined) {
        const r = normalizeEnum(req.body.visibility, SUGGESTION_VISIBILITIES, 'Visibility');
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.visibility = r.value;
      }

      if (req.body.voteRestriction !== undefined) {
        const r = normalizeEnum(req.body.voteRestriction, SUGGESTION_VOTE_RESTRICTIONS, 'Vote restriction');
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.voteRestriction = r.value;
      }

      if (req.body.hideCreator !== undefined) {
        const r = normalizeBoolean(req.body.hideCreator, 'hideCreator');
        if (r.error) return res.status(400).json({ success: false, message: r.error });
        updates.hideCreator = r.value;
      }

      if (req.body.locationId !== undefined) {
        const locId = req.body.locationId;
        if (locId === null || locId === '') {
          updates.locationId = null;
        } else {
          const parsedLocId = parseInt(locId, 10);
          if (isNaN(parsedLocId)) {
            return res.status(400).json({ success: false, message: 'Invalid locationId.' });
          }
          const loc = await Location.findByPk(parsedLocId);
          if (!loc) {
            return res.status(400).json({ success: false, message: 'Location not found.' });
          }
          updates.locationId = parsedLocId;
        }
      }

      const nextVisibility = updates.visibility !== undefined ? updates.visibility : suggestion.visibility;
      const nextVoteRestriction = updates.voteRestriction !== undefined ? updates.voteRestriction : suggestion.voteRestriction;
      const nextLocationId = updates.locationId !== undefined ? updates.locationId : suggestion.locationId;
      if (req.body.recipientKey !== undefined || updates.locationId !== undefined) {
        const nextKey = req.body.recipientKey !== undefined ? req.body.recipientKey : suggestion.recipientKey;
        // Preserve historical office labels when an edit does not change the address.
        if (nextKey !== suggestion.recipientKey || nextLocationId !== suggestion.locationId) {
          const recipientResult = await resolveRecipient(nextKey, nextLocationId);
          if (recipientResult.error) return res.status(400).json({ success: false, message: recipientResult.error });
          Object.assign(updates, recipientResult);
        }
      }
      if (requiresLocation(nextVisibility, nextVoteRestriction) && !nextLocationId) {
        return res.status(400).json({ success: false, message: 'Location is required for local-only suggestions.' });
      }

      if (req.body.category !== undefined) {
        updates.category = req.body.category || null;
      }

      if (
        updates.locationId !== undefined
        ||
        req.body.mapLat !== undefined
        || req.body.mapLng !== undefined
        || req.body.mapIssueType !== undefined
      ) {
        const nextMapBody = {
          mapLat: req.body.mapLat !== undefined ? req.body.mapLat : suggestion.mapLat,
          mapLng: req.body.mapLng !== undefined ? req.body.mapLng : suggestion.mapLng,
          mapIssueType: req.body.mapIssueType !== undefined ? req.body.mapIssueType : suggestion.mapIssueType
        };
        const mapPinResult = normalizeMapPin(nextMapBody, Boolean(nextLocationId));
        if (mapPinResult.error) return res.status(400).json({ success: false, message: mapPinResult.error });
        updates.mapLat = mapPinResult.mapLat;
        updates.mapLng = mapPinResult.mapLng;
        updates.mapIssueType = mapPinResult.mapIssueType;
      }

      if (updates.type === initiative.TYPE && suggestion.type !== initiative.TYPE && !isOwner) {
        return res.status(403).json({ success: false, message: 'Μόνο ο δημιουργός μπορεί να μετατρέψει την πρόταση.' });
      }
      initiative.prepareInitiative(updates, req.body.legislation, suggestion);
      const submission = {
        kind: 'edit', values: updates, tags: req.body.tags,
        targetId: id, version: suggestion.updatedAt.toISOString(),
      };
      if (isOwner && await queueLink(req.user, submission, res)) return;
      // Serialize even ordinary edits against a simultaneous conversion.
      const saved = await sequelize.transaction(async transaction => {
        const current = await Suggestion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!current || current.updatedAt.toISOString() !== submission.version || current.type !== suggestion.type) return false;
        await current.update(updates, { transaction });
        return true;
      });
      if (!saved) return res.status(409).json({ success: false, message: 'Η πρόταση άλλαξε. Ανανεώστε τη σελίδα.' });

      // Sync tags if provided
      if (req.body.tags !== undefined) {
        await syncTags('suggestion', suggestion.id, Array.isArray(req.body.tags) ? req.body.tags : []);
      }
      if (isOwner) auditAdminLinkPublication(req.user, submission, suggestion.id);

      const updated = await Suggestion.findByPk(suggestion.id, {
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
          { model: Location, as: 'location', attributes: ['id', 'name', 'slug'], required: false }
        ]
      });

      const updatedData = await attachTags('suggestion', sanitizeSuggestionAuthor(updated, req.user || null));
      if (updated.type === initiative.TYPE) Object.assign(updatedData, await initiative.supportSummary(updated, req.user.id));
      return res.json({ success: true, data: updatedData, message: 'Suggestion updated.' });
    } catch (error) {
      console.error('Update suggestion error:', error);
      if (error.status === 400) return res.status(400).json({ success: false, message: error.message });
      return res.status(500).json({ success: false, message: 'Error updating suggestion.' });
    }
  },

  /**
   * GET /api/suggestions/:id/solutions
   * List solutions for a suggestion, sorted by score desc.
   */
  getSolutions: async (req, res) => {
    try {
      const suggestionId = parseInt(req.params.id, 10);
      if (isNaN(suggestionId)) return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });

      const suggestion = await Suggestion.findByPk(suggestionId);
      if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found.' });

      const solutions = await Solution.findAll({
        where: { suggestionId },
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] }
        ],
        order: [['createdAt', 'DESC']]
      });

      const userId = req.user?.id;
      const withVotes = await Promise.all(
        solutions.map((s) => attachVoteInfo(s.toJSON(), 'solution', userId))
      );
      withVotes.sort((a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt));

      return res.json({ success: true, data: withVotes });
    } catch (error) {
      console.error('Get solutions error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching solutions.' });
    }
  },

  /**
   * POST /api/suggestions/:id/solutions
   * Create a solution under a suggestion (auth required).
   */
  createSolution: async (req, res) => {
    try {
      const suggestionId = parseInt(req.params.id, 10);
      if (isNaN(suggestionId)) return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });

      const suggestion = await Suggestion.findByPk(suggestionId);
      if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found.' });

      if (suggestion.status === 'implemented' || suggestion.status === 'rejected') {
        return res.status(400).json({ success: false, message: 'Cannot add solutions to a closed suggestion.' });
      }

      const bodyResult = normalizeRequiredText(req.body.body, 'Body', 10, 5000);
      if (bodyResult.error) return res.status(400).json({ success: false, message: bodyResult.error });

      const values = {
        suggestionId,
        body: bodyResult.value,
        authorId: req.user.id
      };
      const submission = { kind: 'solution', values };
      if (await queueLink(req.user, submission, res)) return;
      const solution = await Solution.create(values);
      auditAdminLinkPublication(req.user, submission, solution.id);

      const created = await Solution.findByPk(solution.id, {
        include: [
          { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] }
        ]
      });

      return res.status(201).json({
        success: true,
        data: { ...created.toJSON(), upvotes: 0, downvotes: 0, score: 0, myVote: null },
        message: 'Solution created successfully.'
      });
    } catch (error) {
      console.error('Create solution error:', error);
      return res.status(500).json({ success: false, message: 'Error creating solution.' });
    }
  },

  /**
   * POST /api/suggestions/:id/vote
   * Upvote or downvote a suggestion (auth required).
   * Upsert behavior: if same vote exists → remove it (toggle off).
   * If different vote exists → update it.
   * If no vote exists → create it.
   */
  voteSuggestion: async (req, res) => {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId)) return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });

      const suggestion = await Suggestion.findByPk(targetId);
      if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found.' });

      if (suggestion.type === initiative.TYPE) {
        return res.status(409).json({ success: false, message: 'Χρησιμοποιήστε την υποστήριξη πρωτοβουλίας.' });
      }
      if (suggestion.isOfficialPost) {
        return res.status(403).json({ success: false, message: 'Official organization suggestions are not open for voting.' });
      }

      if (suggestion.voteRestriction === 'locals_only') {
        if (!req.user) {
          return res.status(403).json({ success: false, message: 'Authentication required.' });
        }
        if (req.user) {
          const userRecord = await User.findByPk(req.user.id, { attributes: ['homeLocationId'] });
          if (!userRecord?.homeLocationId) {
            return res.status(403).json({ success: false, message: 'Πρέπει να έχετε αρχική τοποθεσία για να ψηφίσετε σε αυτή την πρόταση.' });
          }
          const ancestorIds = await getAncestorLocationIds(userRecord.homeLocationId, true);
          if (!ancestorIds.includes(suggestion.locationId)) {
            return res.status(403).json({ success: false, message: 'Αυτή η πρόταση είναι μόνο για τοπικούς χρήστες.' });
          }
        }
      }

      return await handleVote(req, res, 'suggestion', targetId);
    } catch (error) {
      console.error('Vote suggestion error:', error);
      return res.status(500).json({ success: false, message: 'Error processing vote.' });
    }
  },

  /**
   * DELETE /api/suggestions/:id
   * Delete a suggestion (owner or admin only).
   */
  deleteSuggestion: async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ success: false, message: 'Invalid suggestion ID.' });

      const suggestion = await Suggestion.findByPk(id);
      if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found.' });

      const isOwner = suggestion.authorId === req.user.id;
      const isPrivileged = ['admin', 'moderator'].includes(req.user.role);

      if (!isOwner && !isPrivileged) {
        return res.status(403).json({ success: false, message: 'Forbidden.' });
      }

      await suggestion.destroy();

      return res.json({ success: true, message: 'Suggestion deleted.' });
    } catch (error) {
      console.error('Delete suggestion error:', error);
      return res.status(500).json({ success: false, message: 'Error deleting suggestion.' });
    }
  },

  /**
   * POST /api/solutions/:id/vote
   * Upvote or downvote a solution (auth required).
   */
  voteSolution: async (req, res) => {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId)) return res.status(400).json({ success: false, message: 'Invalid solution ID.' });

      const solution = await Solution.findByPk(targetId);
      if (!solution) return res.status(404).json({ success: false, message: 'Solution not found.' });

      const parent = await Suggestion.findByPk(solution.suggestionId);
      if (!parent) return res.status(404).json({ success: false, message: 'Suggestion not found.' });
      if (parent.voteRestriction === 'locals_only') {
        const voter = await User.findByPk(req.user.id, { attributes: ['homeLocationId'] });
        const locations = voter?.homeLocationId ? await getAncestorLocationIds(voter.homeLocationId, true) : [];
        if (!parent.locationId || !locations.includes(parent.locationId)) {
          return res.status(403).json({ success: false, message: 'This solution is restricted to local members.' });
        }
      }

      return handleVote(req, res, 'solution', targetId);
    } catch (error) {
      console.error('Vote solution error:', error);
      return res.status(500).json({ success: false, message: 'Error processing vote.' });
    }
  },

  /**
   * GET /api/suggestions/category-counts
   * Get suggestion counts grouped by category.
   */
  getCategoryCounts: async (req, res) => {
    try {
      const where = { category: { [Op.ne]: null } };
      const { status } = req.query;
      if (status) where.status = status;
      if (SUGGESTION_TYPES.includes(req.query.type)) where.type = req.query.type;

      const rows = await Suggestion.findAll({
        attributes: [
          'category',
          [sequelize.fn('COUNT', sequelize.col('id')), 'count']
        ],
        where,
        group: ['category'],
        raw: true
      });

      const counts = {};
      rows.forEach((row) => {
        if (row.category && row.category.trim()) {
          counts[row.category] = parseInt(row.count, 10);
        }
      });

      return res.json({ success: true, data: { counts } });
    } catch (error) {
      console.error('Get suggestion category counts error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching suggestion category counts.' });
    }
  }
};

/**
 * Shared vote upsert/toggle logic.
 */
async function handleVote(req, res, targetType, targetId) {
  const value = parseInt(req.body.value, 10);
  if (!VOTE_VALUES.includes(value)) {
    return res.status(400).json({ success: false, message: 'Vote value must be 1 or -1.' });
  }

  const identityVisibilityResult = normalizeEnum(req.body.identityVisibility || 'anonymous', VOTE_IDENTITY_VISIBILITIES, 'Vote identity visibility');
  if (identityVisibilityResult.error) {
    return res.status(400).json({ success: false, message: identityVisibilityResult.error });
  }

  const userId = req.user.id;
  const identityVisibility = identityVisibilityResult.value;

  const vote = { value, identityVisibility };
  async function recordVote(transaction) {
    const proposal = transaction && await Suggestion.findByPk(targetId, { transaction, lock: transaction.LOCK.UPDATE });
    const where = { userId, targetType, targetId };
    const existing = await SuggestionVote.findOne({ where, transaction });
    if (existing?.value === value && existing.identityVisibility === identityVisibility) {
      await existing.destroy({ transaction });
      return { myVote: null, message: 'Vote removed.' };
    }
    if (existing?.value === value) {
      await existing.update({ identityVisibility }, { transaction });
      return { myVote: vote, message: 'Vote visibility updated.' };
    }
    if (existing) await existing.update(vote, { transaction });
    else await SuggestionVote.create({ ...where, ...vote }, { transaction });

    const update = proposal && value === 1 ? await advanceIfSupported(proposal, transaction) : {};
    return { myVote: vote, update, created: !existing, message: existing ? 'Vote updated.' : 'Vote recorded.' };
  }

  // Serialize support changes with progress edits, including setting a target.
  const result = targetType === 'suggestion' ? await sequelize.transaction(recordVote) : await recordVote();
  const data = await buildVoteSummary(targetType, targetId, result.myVote);
  if (result.created) badgeService.evaluate(userId).catch(err => console.error('Badge evaluation error:', err));
  return res.json({ success: true, data: { ...data, ...result.update }, message: result.message });
}

module.exports = suggestionController;
