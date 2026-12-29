'use strict';

const crypto = require('crypto');
const { Poll, PollOption, PollVote, Comment, User, Location, Organization, LocationLink, Tag, TaggableItem, OrganizationMember, MediaAsset, sequelize } = require('../models');
const { Op } = require('sequelize');
const {
  normalizeRequiredText,
  normalizeOptionalText,
  normalizeBoolean,
  normalizeEnum,
  normalizeInteger,
  normalizeStringArray
} = require('../utils/validators');
const { getDescendantLocationIds, getAncestorLocationIds } = require('../utils/locationUtils');
const { syncTags, attachTags } = require('../utils/tagUtils');
const pollAttachments = require('./pollAttachmentService');
const { currentDescription: votingIntentionDescription } = require('./votingIntentionService');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const POLL_TYPES = ['simple', 'complex', 'binary'];
const BINARY_STYLES = ['yes_no', 'agree_disagree'];
const POLL_VISIBILITIES = ['public', 'private', 'locals_only'];
const VOTE_RESTRICTIONS = ['anyone', 'authenticated', 'locals_only'];
const RESULTS_VISIBILITIES = ['always', 'after_vote', 'after_deadline'];
const POLL_STATUSES = ['active', 'closed', 'archived'];
const ANSWER_TYPES = ['person', 'article', 'custom'];
const VOTE_IDENTITY_VISIBILITIES = ['anonymous', 'public'];
const isVotingIntention = poll => poll.purpose === 'voting_intention';
// Private, stable, per-poll account key; never include in API responses or exports.
const votingIntentionVoterKey = (pollId, source, id) => crypto.createHash('sha256').update(`appofa:poll:${pollId}:${source}:${id}`).digest('hex');
const votingIntentionVoterAttributes = ['googleId', 'emailVerified', 'isVerified'];
const canVoteInVotingIntention = account => Boolean(account?.googleId || account?.emailVerified || account?.isVerified);

const TITLE_MIN_LENGTH = 5;
const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 2000;
const OPTION_TEXT_MIN_LENGTH = 1;
const OPTION_TEXT_MAX_LENGTH = 500;
const HEX_COLOR_REGEX = /^#[0-9a-f]{6}$/i;

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Generate a privacy-preserving, per-poll pseudonymous voter reference.
 * Uses HMAC-SHA256 keyed with POLL_EXPORT_HMAC_SECRET so that:
 *  - The real userId is never exposed.
 *  - The ref is stable for the same (pollId, userId) pair.
 *  - The ref cannot be correlated across polls (pollId is part of the HMAC message).
 *
 * @param {number|string} pollId
 * @param {number|string} userId
 * @returns {string} hex HMAC digest
 */
const computeVoterRef = (pollId, userId) => {
  const secret = process.env.POLL_EXPORT_HMAC_SECRET;
  if (!secret) {
    throw new Error('POLL_EXPORT_HMAC_SECRET environment variable is not set.');
  }
  return crypto.createHmac('sha256', secret).update(`${pollId}:${userId}`).digest('hex');
};

/**
 * Determine whether the creator identity should be hidden from the given user.
 * @param {object} poll - plain poll data (with `hideCreator` and `creatorId` fields)
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {boolean}
 */
const shouldHideCreator = (poll, user) => {
  if (!poll?.hideCreator) return false;
  if (!user) return true;
  if (user.role === 'admin' || user.id === poll.creatorId) return false;
  return true;
};

/**
 * Return a poll JSON object with the creator nulled out if appropriate.
 * @param {object} poll - Sequelize instance or plain object
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {object}
 */
const sanitizePoll = (poll, user) => {
  const data = poll?.toJSON ? poll.toJSON() : poll;
  if (shouldHideCreator(data, user)) {
    const anonymous = { ...data, creator: null };
    delete anonymous.creatorId;
    return anonymous;
  }
  return data;
};

const isOrgScopedPrivatePoll = (poll) => Boolean(poll?.organizationId) && poll.visibility === 'private';

const requiresLocation = (visibility, voteRestriction) =>
  visibility === 'locals_only' || voteRestriction === 'locals_only';

const supportsGuestBreakdown = poll =>
  poll.visibility === 'public' && poll.voteRestriction === 'anyone' && !poll.organizationId && !isVotingIntention(poll);

const canShowGuestVoteBreakdown = (poll, user, hasVoted) =>
  supportsGuestBreakdown(poll)
  && (poll.resultsVisibility === 'always'
    || (poll.resultsVisibility === 'after_vote' && hasVoted)
    || (poll.resultsVisibility === 'after_deadline' && (poll.status === 'closed' || (poll.deadline && new Date(poll.deadline) <= new Date())))
    || (user && (poll.creatorId === user.id || user.role === 'admin')));

// Match locals_only against current declared homes, including descendants.
// Batch the parent walk across the page, never return individual locations.
async function localVoteCountsFor(polls) {
  const parents = new Map();
  let pending = new Set();
  for (const poll of polls) {
    for (const option of poll.options) {
      for (const vote of option.votes || []) {
        const home = vote.user?.homeLocationId;
        if (vote.isAuthenticated && home && home !== poll.locationId) pending.add(home);
      }
    }
  }
  while (pending.size) {
    const rows = await Location.findAll({
      attributes: ['id', 'parent_id'], where: { id: [...pending] }, raw: true
    });
    for (const id of pending) parents.set(id, null);
    for (const row of rows) parents.set(row.id, row.parent_id);
    pending = new Set(rows.map(row => row.parent_id).filter(id => id && !parents.has(id)));
  }
  const counts = {};
  for (const poll of polls) {
    for (const option of poll.options) {
      counts[option.id] = 0;
      for (const vote of option.votes || []) {
        if (!vote.isAuthenticated) continue;
        const seen = new Set();
        let id = vote.user?.homeLocationId;
        while (id && !seen.has(id)) {
          if (id === poll.locationId) {
            counts[option.id] += Number(vote.count ?? 1);
            break;
          }
          seen.add(id);
          id = parents.get(id);
        }
      }
    }
  }
  return counts;
}

// Embeds and vote receipts use the same snapshot for all three counts.
async function getPollVoteCounts(poll, includeBreakdown) {
  const local = includeBreakdown && supportsGuestBreakdown(poll) && poll.locationId;
  const fields = includeBreakdown ? ['optionId', 'isAuthenticated'] : ['optionId'];
  const rows = await PollVote.findAll({
    where: { pollId: poll.id },
    attributes: [...fields, [sequelize.fn('COUNT', sequelize.col('PollVote.id')), 'count']],
    include: local ? [{ model: User, as: 'user', attributes: ['homeLocationId'], required: false }] : [],
    group: local ? [...fields, sequelize.col('user.homeLocationId')] : fields,
    raw: true, nest: true
  });
  const voteCounts = {};
  const authenticatedVoteCounts = {};
  const byOption = new Map();
  for (const row of rows) {
    const { optionId, isAuthenticated, count } = row;
    voteCounts[optionId] = (voteCounts[optionId] || 0) + Number(count);
    if (!isAuthenticated) continue;
    authenticatedVoteCounts[optionId] = (authenticatedVoteCounts[optionId] || 0) + Number(count);
    if (local) {
      if (!byOption.has(optionId)) byOption.set(optionId, { id: optionId, votes: [] });
      byOption.get(optionId).votes.push(row);
    }
  }
  return {
    voteCounts,
    ...(includeBreakdown && { authenticatedVoteCounts }),
    ...(local && { localVoteCounts: await localVoteCountsFor([{ locationId: poll.locationId, options: [...byOption.values()] }]) })
  };
}

const validateHexColor = (value, fieldLabel) => {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string' || !HEX_COLOR_REGEX.test(value.trim())) {
    return { error: `${fieldLabel} must be a valid hex colour.` };
  }
  return { value: value.trim() };
};

const getBinaryOptionsForStyle = (style) => (
  style === 'agree_disagree'
    ? [{ text: 'Συμφωνώ', order: 0 }, { text: 'Διαφωνώ', order: 1 }]
    : [{ text: 'Ναι', order: 0 }, { text: 'Όχι', order: 1 }]
);

const serializePublicVoter = (user) => ({
  id: user.id,
  username: user.username,
  firstNameNative: user.firstNameNative,
  lastNameNative: user.lastNameNative,
  avatar: user.avatar,
  avatarColor: user.avatarColor
});

const inferBinaryStyleFromOptions = (options = []) => {
  const firstText = String(options[0]?.text || '').trim().toLowerCase();
  const secondText = String(options[1]?.text || '').trim().toLowerCase();
  if (firstText === 'συμφωνώ' || secondText === 'διαφωνώ') {
    return 'agree_disagree';
  }
  return 'yes_no';
};

const hasActiveOrgMembership = async (organizationId, userId) => {
  const orgMembership = await OrganizationMember.findOne({
    where: { organizationId, userId, status: 'active' },
    attributes: ['id'],
  });
  return Boolean(orgMembership);
};

const resolvePollOptionMedia = async (option, userId, userRole) => {
  const input = option && typeof option === 'object' ? option : {};
  const mediaAssetIdResult = normalizeInteger(input.mediaAssetId, 'Option media asset id', 1);
  const hasMediaAssetId = input.mediaAssetId !== undefined && input.mediaAssetId !== null && input.mediaAssetId !== '';

  if (hasMediaAssetId && mediaAssetIdResult.error) {
    return { error: mediaAssetIdResult.error };
  }

  if (!hasMediaAssetId) {
    return {
      mediaAssetId: null,
      photoUrl: input.photoUrl || null,
    };
  }

  const asset = await MediaAsset.findByPk(mediaAssetIdResult.value, {
    attributes: ['id', 'uploadedByUserId', 'usageType', 'status', 'deletedAt', 'url', 'variants'],
  });
  if (!asset || asset.deletedAt || asset.status !== 'active') {
    return { error: 'Selected option image is not available.' };
  }

  const userCanManageAny = userRole === 'admin' || userRole === 'moderator';
  const canUseShared = ['admin', 'moderator', 'editor'].includes(userRole) && asset.usageType === 'shared';
  if (!userCanManageAny && asset.uploadedByUserId !== userId && !canUseShared) {
    return { error: 'You do not have permission to use this media asset.' };
  }

  const optionPhotoUrl = asset.variants?.thumbnail?.url || asset.variants?.articleCover?.url || asset.url || null;
  return {
    mediaAssetId: asset.id,
    photoUrl: optionPhotoUrl,
  };
};

/**
 * Returns the poll locationIds that `user` may access for locals_only polls.
 *   - 'all'  → admin user, bypass all location checks
 *   - null   → unauthenticated, no access to locals_only
 *   - []     → authenticated but no homeLocationId, no access to locals_only
 *   - number[] → ancestor location IDs (incl. self) of the user's homeLocationId
 * @param {object|null} user
 * @returns {Promise<'all'|null|number[]>}
 */
const getLocalsOnlyLocationIds = async (user) => {
  if (!user) return null;
  if (user.role === 'admin') return 'all';
  const userRecord = await User.findByPk(user.id, { attributes: ['homeLocationId'] });
  const homeLocationId = userRecord?.homeLocationId;
  if (!homeLocationId) return [];
  return getAncestorLocationIds(homeLocationId, true);
};

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

/**
 * Create a new poll.
 * @param {number} userId - ID of the authenticated creator
 * @param {object} pollData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const createPoll = async (userId, pollData) => {
  const transaction = await sequelize.transaction();

  try {
    const creatorUser = await User.findByPk(userId, { attributes: ['id', 'role'], transaction });
    const creatorRole = creatorUser?.role || 'viewer';
    const {
      title,
      description,
      category,
      tags,
      type,
      binaryStyle,
      allowUserContributions,
      voteRestriction,
      visibility,
      resultsVisibility,
      deadline,
      locationId,
      options,
      hideCreator,
      useCustomColors,
      binaryColors,
      commentsEnabled,
      commentsLocked
    } = pollData;

    // Validate title
    const titleResult = normalizeRequiredText(title, 'Title', TITLE_MIN_LENGTH, TITLE_MAX_LENGTH);
    if (titleResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: titleResult.error };
    }

    // Validate description (optional)
    const descriptionResult = normalizeOptionalText(description, 'Description', null, DESCRIPTION_MAX_LENGTH);
    if (descriptionResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: descriptionResult.error };
    }

    // Validate category (optional)
    const categoryResult = normalizeOptionalText(category, 'Category', null, 100);
    if (categoryResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: categoryResult.error };
    }

    // Validate tags (optional)
    const tagsResult = normalizeStringArray(tags, 'Tags');
    if (tagsResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: tagsResult.error };
    }

    // Validate type
    const typeResult = normalizeEnum(type, POLL_TYPES, 'Poll type');
    if (typeResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: typeResult.error };
    }

    // Validate visibility
    const visibilityResult = normalizeEnum(visibility, POLL_VISIBILITIES, 'Visibility');
    if (visibilityResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: visibilityResult.error };
    }

    // Validate results visibility
    const resultsVisibilityResult = normalizeEnum(resultsVisibility, RESULTS_VISIBILITIES, 'Results visibility');
    if (resultsVisibilityResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: resultsVisibilityResult.error };
    }

    const voteRestrictionResult = normalizeEnum(voteRestriction, VOTE_RESTRICTIONS, 'Vote restriction');
    if (voteRestrictionResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: voteRestrictionResult.error };
    }

    // Validate deadline (optional)
    let deadlineValue = null;
    if (deadline) {
      deadlineValue = new Date(deadline);
      if (isNaN(deadlineValue.getTime())) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'Invalid deadline date.' };
      }
      if (deadlineValue <= new Date()) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'Deadline must be in the future.' };
      }
    }

    // Validate locationId (optional)
    let locationIdValue = null;
    if (locationId !== undefined && locationId !== null) {
      const locationIdResult = normalizeInteger(locationId, 'Location ID', 1);
      if (locationIdResult.error) {
        await transaction.rollback();
        return {
          success: false,
          status: 400,
          message: `${locationIdResult.error} Please select a valid location from the dropdown.`
        };
      }
      locationIdValue = locationIdResult.value;

      // Verify location exists
      const location = await Location.findByPk(locationIdValue);
      if (!location) {
        await transaction.rollback();
        return {
          success: false,
          status: 404,
          message: 'Location not found. Please select a valid location from the dropdown.'
        };
      }
    }

    if (requiresLocation(visibilityResult.value, voteRestrictionResult.value) && !locationIdValue) {
      await transaction.rollback();
      return { success: false, status: 400, message: 'Location is required for local-only polls.' };
    }

    // Validate booleans
    const allowUserContributionsResult = normalizeBoolean(allowUserContributions, 'Allow user contributions');
    if (allowUserContributionsResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: allowUserContributionsResult.error };
    }

    const hideCreatorResult = normalizeBoolean(hideCreator, 'hideCreator');
    if (hideCreatorResult.error) {
      await transaction.rollback();
      return { success: false, status: 400, message: hideCreatorResult.error };
    }

    // Validate options
    // Binary polls auto-create options; skip the min-options check
    const isBinary = typeResult.value === 'binary';
    // If user contributions are allowed, poll can be created with 0 options
    const minOptionsRequired = (isBinary || allowUserContributionsResult.value) ? 0 : 2;
    if (!isBinary && (!Array.isArray(options) || options.length < minOptionsRequired)) {
      await transaction.rollback();
      const errorMessage =
        minOptionsRequired === 0 ? 'Options must be an array.' : 'At least 2 options are required.';
      return { success: false, status: 400, message: errorMessage };
    }

    // Create poll
    const poll = await Poll.create(
      {
        title: titleResult.value,
        description: descriptionResult.value,
        category: categoryResult.value,
        type: typeResult.value,
        allowUserContributions:
          allowUserContributionsResult.value !== undefined ? allowUserContributionsResult.value : false,
        voteRestriction: voteRestrictionResult.value,
        visibility: visibilityResult.value,
        resultsVisibility: resultsVisibilityResult.value,
        deadline: deadlineValue,
        locationId: locationIdValue,
        creatorId: userId,
        status: 'active',
        hideCreator: hideCreatorResult.value !== undefined ? hideCreatorResult.value : false,
        useCustomColors: useCustomColors === true,
        commentsEnabled: commentsEnabled !== false,
        commentsLocked: Boolean(commentsLocked)
      },
      { transaction }
    );

    // Create options
    const createdOptions = [];

    if (isBinary) {
      // Auto-create options based on binaryStyle
      const style = (binaryStyle && BINARY_STYLES.includes(binaryStyle)) ? binaryStyle : 'yes_no';
      const binaryOptions = getBinaryOptionsForStyle(style);

      for (let i = 0; i < binaryOptions.length; i++) {
        const opt = binaryOptions[i];
        const colorResult = validateHexColor(
          useCustomColors && Array.isArray(binaryColors) ? binaryColors[i] : null,
          `Binary option ${i + 1} color`
        );
        if (colorResult.error) {
          await transaction.rollback();
          return { success: false, status: 400, message: colorResult.error };
        }
        const pollOption = await PollOption.create(
          { pollId: poll.id, text: opt.text, order: opt.order, color: colorResult.value },
          { transaction }
        );
        createdOptions.push(pollOption);
      }
    } else {
      for (let i = 0; i < options.length; i++) {
        const option = options[i];
        const optionColorResult = validateHexColor(
          useCustomColors ? option.color : null,
          `Option ${i + 1} color`
        );
        if (optionColorResult.error) {
          await transaction.rollback();
          return { success: false, status: 400, message: optionColorResult.error };
        }

        // For simple polls, text is required
        if (typeResult.value === 'simple') {
          const optionTextResult = normalizeRequiredText(
            option.text,
            `Option ${i + 1} text`,
            OPTION_TEXT_MIN_LENGTH,
            OPTION_TEXT_MAX_LENGTH
          );
          if (optionTextResult.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: optionTextResult.error };
          }

          const pollOption = await PollOption.create(
            {
              pollId: poll.id,
              text: optionTextResult.value,
              order: i,
              color: optionColorResult.value
            },
            { transaction }
          );

          createdOptions.push(pollOption);
        } else {
          const mediaResolution = await resolvePollOptionMedia(option, userId, creatorRole);
          if (mediaResolution.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: mediaResolution.error };
          }
          // For complex polls, answerType is optional
          let answerTypeValue = null;
          if (option.answerType) {
            const answerTypeResult = normalizeEnum(option.answerType, ANSWER_TYPES, 'Answer type');
            if (answerTypeResult.error) {
              await transaction.rollback();
              return { success: false, status: 400, message: answerTypeResult.error };
            }
            answerTypeValue = answerTypeResult.value;
          }

          const pollOption = await PollOption.create(
            {
              pollId: poll.id,
              text: option.text || null,
              mediaAssetId: mediaResolution.mediaAssetId,
              photoUrl: mediaResolution.photoUrl,
              linkUrl: option.linkUrl || null,
              displayText: option.displayText || null,
              answerType: answerTypeValue,
              order: i,
              color: optionColorResult.value
            },
            { transaction }
          );

          createdOptions.push(pollOption);
        }
      }
    }

    // Create LocationLink if locationId is provided
    if (locationIdValue) {
      await LocationLink.create(
        {
          location_id: locationIdValue,
          entity_type: 'poll',
          entity_id: poll.id
        },
        { transaction }
      );
    }

    await pollAttachments.syncAttachments(poll.id, pollData.attachments, userId, transaction);
    await syncTags('poll', poll.id, tagsResult.value ?? [], transaction);

    // Fetch the created poll with associations
    const createdPoll = await Poll.findByPk(poll.id, {
      transaction,
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        },
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color']
        },
        {
          model: Location,
          as: 'location',
          attributes: ['id', 'name', 'slug'],
          required: false
        }
      ]
    });

    const createdPollWithTags = await attachTags('poll', createdPoll.toJSON(), transaction);
    createdPollWithTags.attachments = await pollAttachments.listAttachments(poll.id, transaction);
    await transaction.commit();
    // user object not available here; caller passes it in for sanitization
    // Return raw poll — controller will sanitize with the req.user object
    return { success: true, data: createdPollWithTags };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Error creating poll:', error);
    return {
      success: false,
      status: error.status || 500,
      message: error.status ? error.message : 'Failed to create poll.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get all polls with filtering and pagination.
 * @param {object} filters - query parameters
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const getAllPolls = async (filters, user, clientIp, userAgent) => {
  try {
    const {
      status,
      type,
      visibility,
      category,
      tag,
      search,
      page = 1,
      limit = 10,
      creatorId,
      locationId,
      voteRestriction
    } = filters;

    const normalizedTag = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
    const normalizedSearch = typeof search === 'string' ? search.trim() : '';
    let localsOnlyIds = undefined;
    if (user) {
      localsOnlyIds = await getLocalsOnlyLocationIds(user);
    }

    // Build where clause
    const where = {};

    // Filter by status
    if (status) {
      const statusResult = normalizeEnum(status, POLL_STATUSES, 'Status');
      if (statusResult.error) {
        return { success: false, status: 400, message: statusResult.error };
      }
      where.status = statusResult.value;
    } else if (filters.includeClosed === 'true') {
      where.status = { [Op.in]: ['active', 'closed'] };
    } else {
      // By default, show only active polls
      where.status = 'active';
    }

    if (filters.openOnly === true) {
      where[Op.and] = [{ [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: new Date() } }] }];
    }

    // Filter by type
    if (type) {
      const typeResult = normalizeEnum(type, POLL_TYPES, 'Type');
      if (typeResult.error) {
        return { success: false, status: 400, message: typeResult.error };
      }
      where.type = typeResult.value;
    }

    // Filter by voteRestriction
    if (voteRestriction) {
      const voteRestrictionResult = normalizeEnum(voteRestriction, VOTE_RESTRICTIONS, 'Vote restriction');
      if (voteRestrictionResult.error) {
        return { success: false, status: 400, message: voteRestrictionResult.error };
      }
      where.voteRestriction = voteRestrictionResult.value;
    }

    // Filter by category
    if (category) {
      const categoryResult = normalizeOptionalText(category, 'Category', null, 100);
      if (categoryResult.error) {
        return { success: false, status: 400, message: categoryResult.error };
      }
      where.category = categoryResult.value;
    }

    // Filter by search text
    if (normalizedSearch) {
      const searchOperator = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
      where[Op.or] = [
        { title: { [searchOperator]: `%${normalizedSearch}%` } },
        { description: { [searchOperator]: `%${normalizedSearch}%` } },
        { category: { [searchOperator]: `%${normalizedSearch}%` } }
      ];
    }

    // Filter by visibility based on authentication
    if (visibility) {
      const visibilityResult = normalizeEnum(visibility, POLL_VISIBILITIES, 'Visibility');
      if (visibilityResult.error) {
        return { success: false, status: 400, message: visibilityResult.error };
      }
      const v = visibilityResult.value;

      if (!user && v !== 'public') {
        return { success: false, status: 403, message: 'Access denied.' };
      }

      if (v === 'locals_only' && localsOnlyIds !== 'all') {
        if (!localsOnlyIds || localsOnlyIds.length === 0) {
          return {
            success: true,
            data: {
              polls: [],
              pagination: {
                currentPage: 1,
                totalPages: 0,
                totalItems: 0,
                itemsPerPage: parseInt(limit, 10) || 10
              }
            }
          };
        }
        where.visibility = 'locals_only';
        where.locationId = { [Op.in]: localsOnlyIds };
      } else {
        where.visibility = v;
      }
    } else {
      if (!user) {
        where.visibility = 'public';
      } else if (localsOnlyIds === 'all') {
        // admin - no visibility restriction
      } else if (!localsOnlyIds || localsOnlyIds.length === 0) {
        where.visibility = { [Op.in]: ['public', 'private'] };
      } else {
        where[Op.and] = [
          ...(where[Op.and] || []),
          {
            [Op.or]: [
              { visibility: { [Op.in]: ['public', 'private'] } },
              { visibility: 'locals_only', locationId: { [Op.in]: localsOnlyIds } }
            ]
          }
        ];
      }
    }

    // Filter by creator (only allowed for authenticated users)
    if (creatorId !== undefined) {
      if (!user) {
        return { success: false, status: 401, message: 'Authentication required.' };
      }
      const parsedCreatorId = Number(creatorId);
      if (!Number.isInteger(parsedCreatorId) || parsedCreatorId < 1) {
        return { success: false, status: 400, message: 'Invalid creator ID.' };
      }
      if (user.role !== 'admin' && user.id !== parsedCreatorId) {
        return { success: false, status: 403, message: 'Access denied.' };
      }
      where.creatorId = parsedCreatorId;
      // When filtering by creator, include all statuses (not just active) if not specified
      if (!status) {
        delete where.status;
      }
    }

    // Filter by location (and its descendants) via LocationLink
    if (locationId) {
      const parsedLocationId = parseInt(locationId, 10);
      if (!isNaN(parsedLocationId)) {
        const locationIds = await getDescendantLocationIds(parsedLocationId, true);
        const linkedPollIds = await LocationLink.findAll({
          where: { location_id: { [Op.in]: locationIds }, entity_type: 'poll' },
          attributes: ['entity_id'],
          raw: true
        });
        // Use -1 sentinel when no matches to ensure an empty result set without SQL errors
        where.id = { [Op.in]: linkedPollIds.length > 0 ? linkedPollIds.map(l => l.entity_id) : [-1] };
      }
    }

    // Pagination
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    if (isNaN(pageNum) || pageNum < 1) {
      return { success: false, status: 400, message: 'Invalid page number.' };
    }

    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      return { success: false, status: 400, message: 'Limit must be between 1 and 100.' };
    }

    const offset = (pageNum - 1) * limitNum;

    // Filter by tag using TaggableItems (supports partial prefix matching)
    if (normalizedTag) {
      const tagWhere = sequelize.getDialect() === 'postgres'
        ? { name: { [Op.iLike]: `%${normalizedTag}%` } }
        : { name: { [Op.like]: `%${normalizedTag}%` } };
      const matchingTags = await Tag.findAll({
        where: tagWhere,
        attributes: ['id'],
        raw: true
      });
      if (matchingTags.length === 0) {
        return {
          success: true,
          data: {
            polls: [],
            pagination: { currentPage: pageNum, totalPages: 0, totalItems: 0, itemsPerPage: limitNum }
          }
        };
      }
      const matchingTagIds = matchingTags.map((t) => t.id);
      const linkedItems = await TaggableItem.findAll({
        where: { tagId: { [Op.in]: matchingTagIds }, entityType: 'poll' },
        attributes: ['entityId'],
        raw: true
      });
      const linkedIds = [...new Set(linkedItems.map((i) => i.entityId))];
      where.id = { [Op.in]: linkedIds.length > 0 ? linkedIds : [-1] };
    }

    // Apply organization privacy before pagination, including location searches.
    if (user && user.role !== 'admin' && !filters.personal && (!visibility || visibility === 'private')) {
      const memberships = await OrganizationMember.findAll({
        where: { userId: user.id, status: 'active' }, attributes: ['organizationId'], raw: true,
      });
      where[Op.and] = [...(where[Op.and] || []), {
        [Op.or]: [
          { visibility: { [Op.ne]: 'private' } }, { organizationId: null },
          { organizationId: { [Op.in]: memberships.map(row => row.organizationId) } },
        ],
      }];
    }

    // Personal queues are filtered before pagination, using the same home-area
    // hierarchy as voting permissions (including for administrators).
    if (filters.personal) {
      if (!user) return { success: false, status: 401, message: 'Authentication required.' };
      if (!['unanswered', 'answered'].includes(filters.personal)) {
        return { success: false, status: 400, message: 'Invalid personal poll filter.' };
      }
      const account = await User.findByPk(user.id, { attributes: ['homeLocationId', ...votingIntentionVoterAttributes] });
      const areaIds = account?.homeLocationId ? await getAncestorLocationIds(account.homeLocationId, true) : [];
      const links = await LocationLink.findAll({
        where: { location_id: { [Op.in]: areaIds }, entity_type: 'poll' },
        attributes: ['entity_id'], raw: true
      });
      const memberships = await OrganizationMember.findAll({
        where: { userId: user.id, status: 'active' }, attributes: ['organizationId'], raw: true
      });
      const votes = await PollVote.findAll({ where: { userId: user.id }, attributes: ['pollId'], raw: true });
      where[Op.and] = [
        ...(where[Op.and] || []),
        { [Op.or]: [{ locationId: { [Op.in]: areaIds } }, { id: { [Op.in]: links.map(link => link.entity_id) } }] },
        { [Op.or]: [{ organizationId: null }, { organizationId: { [Op.in]: memberships.map(member => member.organizationId) } }] },
        { [Op.or]: [{ voteRestriction: { [Op.ne]: 'locals_only' } }, { locationId: { [Op.in]: areaIds } }] },
        { id: { [filters.personal === 'answered' ? Op.in : Op.notIn]: votes.map(vote => vote.pollId) } }
      ];
      if (filters.personal === 'unanswered') {
        where.status = 'active';
        where[Op.and].push({ [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: new Date() } }] });
        if (!canVoteInVotingIntention(account)) where[Op.and].push({ [Op.or]: [{ purpose: null }, { purpose: { [Op.ne]: 'voting_intention' } }] });
      } else if (!status) {
        delete where.status;
      }
    }

    const { count, rows: polls } = await Poll.findAndCountAll({
      where,
      distinct: true,
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        },
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
          include: [
            {
              model: PollVote,
              as: 'votes',
              attributes: ['id', 'isAuthenticated'],
              include: [{ model: User, as: 'user', attributes: ['homeLocationId'], required: false }]
            }
          ]
        },
        {
          model: Location,
          as: 'location',
          attributes: ['id', 'name', 'slug'],
          required: false
        },
        {
          model: Organization,
          as: 'organization',
          attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified'],
          required: false
        }
      ],
      limit: limitNum,
      offset: offset,
      order: [
        ...(filters.sort === 'popular' ? [[sequelize.literal('(SELECT COUNT(*) FROM "PollVotes" WHERE "PollVotes"."pollId" = "Poll"."id")'), 'DESC']] : []),
        ['createdAt', 'DESC'],
        [{ model: PollOption, as: 'options' }, 'order', 'ASC']
      ]
    });

    const pollData = polls.map(poll => poll.toJSON());

    // Attach the viewer's vote before applying the results visibility rules.
    if (user) {
      const pollIds = pollData.map(p => p.id);
      if (pollIds.length > 0) {
        const userVotes = await PollVote.findAll({
          where: { pollId: { [Op.in]: pollIds }, userId: user.id },
          attributes: ['pollId', 'optionId', 'createdAt', 'identityVisibility']
        });
        const voteMap = {};
        for (const v of userVotes) {
          voteMap[v.pollId] = { optionId: v.optionId, createdAt: v.createdAt, identityVisibility: v.identityVisibility };
        }
        for (const p of pollData) {
          if (voteMap[p.id]) {
            p.userVote = voteMap[p.id];
          }
        }
      }
    } else if (clientIp && userAgent) {
      const pollIds = pollData.map(p => p.id);
      if (pollIds.length > 0) {
        const anonVotes = await PollVote.findAll({
          where: { pollId: { [Op.in]: pollIds }, userId: null, ipAddress: clientIp, userAgent },
          attributes: ['pollId', 'optionId', 'createdAt', 'identityVisibility']
        });
        const voteMap = {};
        for (const v of anonVotes) {
          voteMap[v.pollId] = { optionId: v.optionId, createdAt: v.createdAt, identityVisibility: v.identityVisibility };
        }
        for (const p of pollData) {
          if (voteMap[p.id]) {
            p.userVote = voteMap[p.id];
          }
        }
      }
    }

    const localCounts = await localVoteCountsFor(pollData.filter(poll =>
      poll.locationId && canShowGuestVoteBreakdown(poll, user, Boolean(poll.userVote))));
    for (const poll of pollData) {
      const includeBreakdown = canShowGuestVoteBreakdown(poll, user, Boolean(poll.userVote));
      poll.options = poll.options.map(({ votes = [], ...option }) => ({
        ...option,
        voteCount: votes.length,
        ...(includeBreakdown && { authenticatedVotes: votes.filter(vote => vote.isAuthenticated).length }),
        ...(includeBreakdown && poll.locationId && { localVotes: localCounts[option.id] })
      }));
      poll.totalVotes = poll.options.reduce((sum, option) => sum + option.voteCount, 0);
      if (isVotingIntention(poll)) poll.description = votingIntentionDescription(poll.description);
    }

    const pollsWithTags = await attachTags('poll', pollData.map(poll => sanitizePoll(poll, user)));

    return {
      success: true,
      data: {
        polls: pollsWithTags,
        pagination: {
          currentPage: pageNum,
          totalPages: Math.ceil(count / limitNum),
          totalItems: count,
          itemsPerPage: limitNum
        }
      }
    };
  } catch (error) {
    console.error('Error fetching polls:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to fetch polls.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

// Shared by poll details and protected attachment downloads.
const getPollAccessError = async (poll, user, access = {}) => {
  // Check visibility permissions
  // 'private' = any authenticated user can view (Μόνο Συνδεδεμένοι)
  if (poll.visibility === 'private' && !isOrgScopedPrivatePoll(poll) && !user) {
    return { success: false, status: 403, message: 'Access denied. This poll is private.' };
  }

  if (poll.visibility === 'locals_only') {
    if (!user) {
      return {
        success: false,
        status: 403,
        message: 'Access denied. Authentication required for local polls.'
      };
    }
    if (user.role !== 'admin') {
      const localsOnlyIds = access.locals ??= await getLocalsOnlyLocationIds(user);
      if (
        localsOnlyIds !== 'all'
        && (!poll.locationId || !localsOnlyIds.includes(poll.locationId))
      ) {
        return {
          success: false,
          status: 403,
          message: 'Access denied. This poll is restricted to local members.'
        };
      }
    }
  }

  // Org-scoped membership visibility check
  if (isOrgScopedPrivatePoll(poll)) {
    // 'private' for org polls means members_only — already handled by org controller for org-fetched polls,
    // but direct /api/polls/:id access also needs guarding
    if (!user) {
      return { success: false, status: 401, message: 'Authentication required to view this poll.' };
    }
    if (user.role !== 'admin') {
      if (!access.organizations) {
        const memberships = await OrganizationMember.findAll({
          where: { userId: user.id, status: 'active' }, attributes: ['organizationId'], raw: true,
        });
        access.organizations = new Set(memberships.map(row => row.organizationId));
      }
      if (!access.organizations.has(poll.organizationId)) {
        return { success: false, status: 403, message: 'Access denied. This poll is restricted to organization members.' };
      }
    }
  }
  return null;
};

/** Get a specific poll, checking visibility before returning its attachments. */
const getPollById = async (pollId, user, clientIp, userAgent) => {
  try {
    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        },
        {
          model: Location,
          as: 'location',
          attributes: ['id', 'name', 'slug', 'population', 'population_override'],
          required: false
        },
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
          include: [
            {
              model: PollVote,
              as: 'votes',
              attributes: ['id', 'isAuthenticated', 'identityVisibility'],
              include: [
                {
                  model: User,
                  as: 'user',
                  attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'homeLocationId'],
                  required: false
                }
              ]
            }
          ]
        }
      ],
      order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC']]
    });

    if (!poll) {
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    const accessError = await getPollAccessError(poll, user);
    if (accessError) return accessError;

    // Add vote statistics
    const pollData = poll.toJSON();
    pollData.attachments = await pollAttachments.listAttachments(pollId);
    const originalOptions = pollData.options;
    pollData.options = pollData.options.map(option => {
      const publicVoters = (option.votes || [])
        .filter(v => v.identityVisibility === 'public' && v.user)
        .map(v => serializePublicVoter(v.user));
      return {
        ...option,
        voteCount: option.votes ? option.votes.length : 0,
        authenticatedVotes: option.votes ? option.votes.filter(v => v.isAuthenticated).length : 0,
        publicVoterCount: publicVoters.length,
        publicVoters,
        votes: undefined
      };
    });
    pollData.totalVotes = pollData.options.reduce((sum, opt) => sum + opt.voteCount, 0);
    pollData.totalAuthenticatedVotes = pollData.options.reduce(
      (sum, opt) => sum + opt.authenticatedVotes,
      0
    );

    const responsePoll = sanitizePoll(pollData, user);

    if (isVotingIntention(poll)) {
      const voter = user ? await User.findByPk(user.id, { attributes: votingIntentionVoterAttributes }) : null;
      responsePoll.votingIntentionEligible = canVoteInVotingIntention(voter);
      responsePoll.description = votingIntentionDescription(responsePoll.description);
    }

    // Check if user has voted
    if (user) {
      const userVote = await PollVote.findOne({
        where: { pollId, userId: user.id }
      });
      if (userVote) {
        responsePoll.userVote = {
          optionId: userVote.optionId,
          createdAt: userVote.createdAt,
          identityVisibility: userVote.identityVisibility
        };
      }
    } else if (clientIp && userAgent) {
      const anonVote = await PollVote.findOne({
        where: { pollId, userId: null, ipAddress: clientIp, userAgent }
      });
      if (anonVote) {
        responsePoll.userVote = {
          optionId: anonVote.optionId,
          createdAt: anonVote.createdAt,
          identityVisibility: anonVote.identityVisibility
        };
      }
    }

    if (poll.locationId && canShowGuestVoteBreakdown(poll, user, Boolean(responsePoll.userVote))) {
      const counts = await localVoteCountsFor([{ locationId: poll.locationId, options: originalOptions }]);
      for (const option of responsePoll.options) option.localVotes = counts[option.id];
    }
    const responsePollWithTags = await attachTags('poll', responsePoll);
    return { success: true, data: responsePollWithTags };
  } catch (error) {
    console.error('Error fetching poll:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to fetch poll.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Update a poll.
 * @param {number|string} pollId
 * @param {number} userId - authenticated user's ID
 * @param {string} userRole - authenticated user's role
 * @param {object} updateData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const updatePoll = async (pollId, userId, userRole, updateData) => {
  const transaction = await sequelize.transaction();

  try {
    // Coordinate ballot edits with the first verified vote.
    await Poll.findByPk(pollId, { transaction, lock: transaction.LOCK.UPDATE });
    const {
      title,
      description,
      category,
      tags,
      binaryStyle,
      deadline,
      status,
      locationId,
      visibility,
      voteRestriction,
      resultsVisibility,
      hideCreator,
      options,
      useCustomColors,
      allowUserContributions,
      binaryColors,
      commentsEnabled,
      commentsLocked
    } = updateData;

    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: PollVote,
          as: 'votes'
        }
      ],
      transaction
    });

    if (!poll) {
      await transaction.rollback();
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    // Binary polls do not allow updating options
    if (poll.type === 'binary' && options !== undefined) {
      await transaction.rollback();
      return { success: false, status: 400, message: 'Cannot modify options of a binary poll.' };
    }

    // Check permissions - must be creator or admin
    if (poll.creatorId !== userId && userRole !== 'admin') {
      await transaction.rollback();
      return {
        success: false,
        status: 403,
        message: 'Access denied. Only the poll creator or admin can update this poll.'
      };
    }

    const updates = {};

    if (isVotingIntention(poll)) {
      const protectedFields = ['type', 'visibility', 'voteRestriction', 'resultsVisibility', 'allowUserContributions'];
      if (protectedFields.some(field => updateData[field] !== undefined && updateData[field] !== poll[field])) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'Voting-intention participation and privacy rules cannot be changed.' };
      }
      if (options !== undefined && poll.votes?.length) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'Start a new round to change parties after voting has begun.' };
      }
    }

    // Validate and update title
    if (title !== undefined) {
      const titleResult = normalizeRequiredText(title, 'Title', TITLE_MIN_LENGTH, TITLE_MAX_LENGTH);
      if (titleResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: titleResult.error };
      }
      updates.title = titleResult.value;
    }

    // Validate and update description
    if (description !== undefined) {
      const descriptionResult = normalizeOptionalText(
        description,
        'Description',
        null,
        DESCRIPTION_MAX_LENGTH
      );
      if (descriptionResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: descriptionResult.error };
      }
      updates.description = descriptionResult.value;
    }

    // Validate and update category
    if (category !== undefined) {
      const categoryResult = normalizeOptionalText(category, 'Category', null, 100);
      if (categoryResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: categoryResult.error };
      }
      updates.category = categoryResult.value;
    }

    // Validate and update tags
    let tagsToSync = undefined;
    if (tags !== undefined) {
      const tagsResult = normalizeStringArray(tags, 'Tags');
      if (tagsResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: tagsResult.error };
      }
      tagsToSync = tagsResult.value ?? [];
    }

    // Validate and update deadline
    if (deadline !== undefined) {
      if (deadline === null) {
        updates.deadline = null;
      } else {
        const deadlineValue = new Date(deadline);
        if (isNaN(deadlineValue.getTime())) {
          await transaction.rollback();
          return { success: false, status: 400, message: 'Invalid deadline date.' };
        }
        updates.deadline = deadlineValue;
      }
    }

    // Validate and update status
    if (status !== undefined) {
      const statusResult = normalizeEnum(status, POLL_STATUSES, 'Status');
      if (statusResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: statusResult.error };
      }
      updates.status = statusResult.value;
    }

    // Validate and update visibility
    if (visibility !== undefined) {
      const visibilityResult = normalizeEnum(visibility, POLL_VISIBILITIES, 'Visibility');
      if (visibilityResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: visibilityResult.error };
      }
      updates.visibility = visibilityResult.value;
    }

    if (voteRestriction !== undefined) {
      const voteRestrictionResult = normalizeEnum(voteRestriction, VOTE_RESTRICTIONS, 'Vote restriction');
      if (voteRestrictionResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: voteRestrictionResult.error };
      }
      updates.voteRestriction = voteRestrictionResult.value;
    }

    // Validate and update results visibility
    if (resultsVisibility !== undefined) {
      const resultsVisibilityResult = normalizeEnum(resultsVisibility, RESULTS_VISIBILITIES, 'Results visibility');
      if (resultsVisibilityResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: resultsVisibilityResult.error };
      }
      updates.resultsVisibility = resultsVisibilityResult.value;
    }

    // Validate and update locationId
    if (locationId !== undefined) {
      if (locationId === null) {
        updates.locationId = null;
      } else {
        const locationIdResult = normalizeInteger(locationId, 'Location ID', 1);
        if (locationIdResult.error) {
          await transaction.rollback();
          return {
            success: false,
            status: 400,
            message: `${locationIdResult.error} Please select a valid location from the dropdown.`
          };
        }
        // Verify location exists
        const location = await Location.findByPk(locationIdResult.value);
        if (!location) {
          await transaction.rollback();
          return {
            success: false,
            status: 404,
            message: 'Location not found. Please select a valid location from the dropdown.'
          };
        }
        updates.locationId = locationIdResult.value;
      }
    }

    const nextVoteRestriction = updates.voteRestriction ?? poll.voteRestriction;
    const nextVisibility = updates.visibility ?? poll.visibility;
    const nextLocationId = updates.locationId !== undefined ? updates.locationId : poll.locationId;
    if (requiresLocation(nextVisibility, nextVoteRestriction) && !nextLocationId) {
      await transaction.rollback();
      return { success: false, status: 400, message: 'Location is required for local-only polls.' };
    }

    if (hideCreator !== undefined) {
      const hideCreatorResult = normalizeBoolean(hideCreator, 'hideCreator');
      if (hideCreatorResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: hideCreatorResult.error };
      }
      updates.hideCreator = hideCreatorResult.value;
    }

    if (useCustomColors !== undefined) {
      updates.useCustomColors = useCustomColors === true;
    }

    if (allowUserContributions !== undefined) {
      const allowUserContributionsResult = normalizeBoolean(allowUserContributions, 'Allow user contributions');
      if (allowUserContributionsResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: allowUserContributionsResult.error };
      }
      updates.allowUserContributions = allowUserContributionsResult.value;
    }

    if (commentsEnabled !== undefined) {
      const commentsEnabledResult = normalizeBoolean(commentsEnabled, 'commentsEnabled');
      if (commentsEnabledResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: commentsEnabledResult.error };
      }
      updates.commentsEnabled = commentsEnabledResult.value;
    }

    if (commentsLocked !== undefined) {
      const commentsLockedResult = normalizeBoolean(commentsLocked, 'commentsLocked');
      if (commentsLockedResult.error) {
        await transaction.rollback();
        return { success: false, status: 400, message: commentsLockedResult.error };
      }
      updates.commentsLocked = commentsLockedResult.value;
    }

    // Update the poll
    await poll.update(updates, { transaction });

    const nextUseCustomColors = updates.useCustomColors ?? poll.useCustomColors;

    if (poll.type === 'binary') {
      if (binaryStyle !== undefined && !BINARY_STYLES.includes(binaryStyle)) {
        await transaction.rollback();
        return { success: false, status: 400, message: `Binary style must be one of: ${BINARY_STYLES.join(', ')}.` };
      }

      if (binaryStyle !== undefined || binaryColors !== undefined || useCustomColors !== undefined) {
        const existingOptions = await PollOption.findAll({
          where: { pollId },
          order: [['order', 'ASC']],
          transaction
        });
        const style = binaryStyle && BINARY_STYLES.includes(binaryStyle)
          ? binaryStyle
          : inferBinaryStyleFromOptions(existingOptions);
        const binaryOptions = getBinaryOptionsForStyle(style);

        for (let i = 0; i < binaryOptions.length; i++) {
          const colorResult = validateHexColor(
            nextUseCustomColors && Array.isArray(binaryColors) ? binaryColors[i] : null,
            `Binary option ${i + 1} color`
          );
          if (colorResult.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: colorResult.error };
          }

          const payload = {
            text: binaryOptions[i].text,
            order: binaryOptions[i].order,
            color: colorResult.value
          };

          if (existingOptions[i]) {
            await existingOptions[i].update(payload, { transaction });
          } else {
            await PollOption.create({ pollId, ...payload }, { transaction });
          }
        }
      }
    } else if (options !== undefined) {
      if (!Array.isArray(options)) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'Options must be an array.' };
      }

      const nextAllowUserContributions = updates.allowUserContributions ?? poll.allowUserContributions;
      const minOptionsRequired = nextAllowUserContributions ? 0 : 2;
      const submittedOptions = options.filter(option => option && typeof option === 'object');
      if (submittedOptions.length < minOptionsRequired) {
        await transaction.rollback();
        return { success: false, status: 400, message: 'At least 2 options are required.' };
      }

      const existingOptions = await PollOption.findAll({ where: { pollId }, transaction });
      const existingOptionIds = new Set(existingOptions.map(option => option.id));
      const keptOptionIds = [];

      for (let i = 0; i < submittedOptions.length; i++) {
        const optionData = submittedOptions[i];
        const optionColorResult = validateHexColor(
          nextUseCustomColors ? optionData.color : null,
          `Option ${i + 1} color`
        );
        if (optionColorResult.error) {
          await transaction.rollback();
          return { success: false, status: 400, message: optionColorResult.error };
        }

        let optionText = null;
        if (poll.type === 'simple') {
          const optionTextResult = normalizeRequiredText(
            optionData.text,
            `Option ${i + 1} text`,
            OPTION_TEXT_MIN_LENGTH,
            OPTION_TEXT_MAX_LENGTH
          );
          if (optionTextResult.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: optionTextResult.error };
          }
          optionText = optionTextResult.value;
        } else {
          const optionTextResult = normalizeOptionalText(
            optionData.text,
            `Option ${i + 1} text`,
            null,
            OPTION_TEXT_MAX_LENGTH
          );
          if (optionTextResult.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: optionTextResult.error };
          }
          optionText = optionTextResult.value;
        }

        let answerTypeValue = null;
        if (poll.type === 'complex' && optionData.answerType) {
          const answerTypeResult = normalizeEnum(optionData.answerType, ANSWER_TYPES, 'Answer type');
          if (answerTypeResult.error) {
            await transaction.rollback();
            return { success: false, status: 400, message: answerTypeResult.error };
          }
          answerTypeValue = answerTypeResult.value;
        }

        const mediaResolution = poll.type === 'complex'
          ? await resolvePollOptionMedia(optionData, userId, userRole)
          : { mediaAssetId: null, photoUrl: null };
        if (mediaResolution.error) {
          await transaction.rollback();
          return { success: false, status: 400, message: mediaResolution.error };
        }

        const optionPayload = {
          text: optionText,
          mediaAssetId: poll.type === 'complex' ? mediaResolution.mediaAssetId : null,
          photoUrl: poll.type === 'complex' ? mediaResolution.photoUrl : null,
          linkUrl: poll.type === 'complex' ? (optionData.linkUrl || null) : null,
          displayText: poll.type === 'complex' ? (optionData.displayText || null) : null,
          answerType: answerTypeValue,
          order: i,
          color: optionColorResult.value
        };

        if (optionData.id !== undefined && optionData.id !== null) {
          const optionIdResult = normalizeInteger(optionData.id, `Option ${i + 1} ID`, 1);
          if (optionIdResult.error || !existingOptionIds.has(optionIdResult.value)) {
            await transaction.rollback();
            return { success: false, status: 400, message: 'Invalid poll option.' };
          }

          await PollOption.update(optionPayload, {
            where: { id: optionIdResult.value, pollId },
            transaction
          });
          keptOptionIds.push(optionIdResult.value);
        } else {
          const createdOption = await PollOption.create({ pollId, ...optionPayload }, { transaction });
          keptOptionIds.push(createdOption.id);
        }
      }

      await PollOption.destroy({
        where: {
          pollId,
          ...(keptOptionIds.length > 0 ? { id: { [Op.notIn]: keptOptionIds } } : {})
        },
        transaction
      });
    } else if (useCustomColors === false) {
      await PollOption.update({ color: null }, { where: { pollId }, transaction });
    }

    // Update LocationLink if locationId changed
    if (locationId !== undefined) {
      // Remove existing location link
      await LocationLink.destroy(
        {
          where: {
            entity_type: 'poll',
            entity_id: pollId
          },
          transaction
        }
      );

      // Create new location link if locationId is provided
      if (updates.locationId) {
        await LocationLink.create(
          {
            location_id: updates.locationId,
            entity_type: 'poll',
            entity_id: pollId
          },
          { transaction }
        );
      }
    }

    await pollAttachments.syncAttachments(pollId, updateData.attachments, userId, transaction);
    await transaction.commit();

    // Sync tags if provided (outside transaction)
    if (tagsToSync !== undefined) {
      await syncTags('poll', pollId, tagsToSync);
    }

    // Fetch updated poll with associations
    const updatedPoll = await Poll.findByPk(pollId, {
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        },
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color']
        },
        {
          model: Location,
          as: 'location',
          attributes: ['id', 'name', 'slug'],
          required: false
        }
      ],
      order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC']]
    });

    const updatedPollData = await attachTags('poll', updatedPoll.toJSON());
    updatedPollData.attachments = await pollAttachments.listAttachments(pollId);
    // Return the raw poll; the controller sanitizes with req.user
    return { success: true, data: updatedPollData };
  } catch (error) {
    // Safely rollback transaction if it hasn't been committed
    if (transaction && !transaction.finished) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error('Error rolling back transaction:', rollbackError);
      }
    }
    console.error('Error updating poll:', error);
    return {
      success: false,
      status: error.status || 500,
      message: error.status ? error.message : 'Failed to update poll.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Delete a poll and all related data.
 * @param {number|string} pollId
 * @param {number} userId
 * @param {string} userRole
 * @returns {Promise<{success: boolean, status?: number, message?: string, error?: string}>}
 */
const deletePoll = async (pollId, userId, userRole) => {
  const transaction = await sequelize.transaction();

  try {
    const poll = await Poll.findByPk(pollId, { transaction });

    if (!poll) {
      await transaction.rollback();
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    // Check permissions - must be creator or admin
    if (poll.creatorId !== userId && userRole !== 'admin') {
      await transaction.rollback();
      return {
        success: false,
        status: 403,
        message: 'Access denied. Only the poll creator or admin can delete this poll.'
      };
    }

    // Delete polymorphic Comments for this poll (no FK cascade, must be explicit)
    await Comment.destroy({
      where: {
        entityType: 'poll',
        entityId: pollId
      },
      transaction
    });

    // Delete LocationLink rows for this poll
    await LocationLink.destroy({
      where: {
        entity_type: 'poll',
        entity_id: pollId
      },
      transaction
    });

    await pollAttachments.deletePollAttachments(pollId, transaction);

    // Delete the poll; DB-level CASCADE handles PollVotes and PollOptions
    await poll.destroy({ transaction });

    await transaction.commit();

    return { success: true, data: null };
  } catch (error) {
    await transaction.rollback();
    console.error('Error deleting poll:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to delete poll.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Vote on a poll.
 * @param {number|string} pollId
 * @param {number|string} optionId
 * @param {number|null} userId - null for unauthenticated votes
 * @param {string|null} userRole
 * @param {string} clientIp
 * @param {string} userAgent
 * @param {string} identityVisibility
 * @param {string|null} guestVoterId - per-browser id for anonymous votes, used to move them to an account at sign-in
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const votePoll = async (pollId, optionId, userId, userRole, clientIp, userAgent, identityVisibility = 'anonymous', guestVoterId = null) => {
  let transaction = null;
  try {
    // Validate optionId
    const optionIdResult = normalizeInteger(optionId, 'Option ID', 1);
    if (optionIdResult.error) {
      return { success: false, status: 400, message: optionIdResult.error };
    }

    const identityVisibilityResult = normalizeEnum(identityVisibility || 'anonymous', VOTE_IDENTITY_VISIBILITIES, 'Vote identity visibility');
    if (identityVisibilityResult.error) {
      return { success: false, status: 400, message: identityVisibilityResult.error };
    }

    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: PollOption,
          as: 'options'
        }
      ]
    });

    if (!poll) {
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    // Check if poll is active
    if (poll.status !== 'active') {
      return { success: false, status: 400, message: 'This poll is not active.' };
    }

    // Check if poll has expired
    if (poll.deadline && new Date(poll.deadline) < new Date()) {
      return { success: false, status: 400, message: 'This poll has expired.' };
    }

    // Verify option belongs to this poll
    const option = poll.options.find(opt => opt.id === optionIdResult.value);
    if (!option) {
      return { success: false, status: 400, message: 'Invalid option for this poll.' };
    }

    if (poll.voteRestriction === 'authenticated') {
      if (!userId) {
        return {
          success: false,
          status: 401,
          message: 'Authentication required to vote on this poll.'
        };
      }
    } else if (poll.voteRestriction === 'locals_only') {
      if (!userId) {
        return {
          success: false,
          status: 403,
          message: 'Authentication required. This poll is for local members only.'
        };
      }
      if (userId) {
        const userRecord = await User.findByPk(userId, { attributes: ['homeLocationId'] });
        const homeLocationId = userRecord?.homeLocationId;
        if (!homeLocationId) {
          return {
            success: false,
            status: 403,
            message: 'Access denied. You must have a home location to vote on local polls.'
          };
        }
        if (!poll.locationId) {
          return {
            success: false,
            status: 403,
            message: 'Access denied. This poll has no associated location.'
          };
        }
        const ancestorIds = await getAncestorLocationIds(homeLocationId, true);
        if (!ancestorIds.includes(poll.locationId)) {
          return {
            success: false,
            status: 403,
            message: 'Access denied. This poll is restricted to local members.'
          };
        }
      }
    }

    // Org-scoped polls: enforce active membership
    if (poll.organizationId) {
      if (!userId) {
        return { success: false, status: 401, message: 'Authentication required to vote on organization polls.' };
      }
      if (userId) {
        const isMember = await hasActiveOrgMembership(poll.organizationId, userId);
        if (!isMember) {
          return { success: false, status: 403, message: 'Access denied. This poll is restricted to organization members.' };
        }
      }
    }

    const votingIntention = isVotingIntention(poll);
    if (!userId && (poll.visibility !== 'public' || votingIntention)) {
      return { success: false, status: 403, message: 'Authentication required for this poll.' };
    }

    transaction = await sequelize.transaction();
    let vote;
    const isAuthenticated = !!userId;
    const voteIdentityVisibility = isAuthenticated && !votingIntention ? identityVisibilityResult.value : 'anonymous';

    let voterKey = null;
    let accountVoterKey = null;
    let googleId = null;
    if (votingIntention) {
      const lockedPoll = await Poll.findByPk(pollId, { transaction, lock: transaction.LOCK.UPDATE });
      const currentOption = await PollOption.findOne({ where: { id: optionIdResult.value, pollId }, transaction });
      if (!lockedPoll || lockedPoll.status !== 'active' || (lockedPoll.deadline && new Date(lockedPoll.deadline) <= new Date()) || !currentOption) {
        await transaction.rollback();
        return { success: false, status: 409, message: 'Η ψηφοφορία άλλαξε ή έληξε. Ανανεώστε τη σελίδα.' };
      }
    }

    // Serialize account votes with changes to their voting restriction and linked identity.
    const voter = isAuthenticated ? await User.findByPk(userId, {
      attributes: votingIntention ? ['id', 'pollVotingBlocked', ...votingIntentionVoterAttributes] : ['id', 'pollVotingBlocked'],
      transaction,
      lock: transaction.LOCK.UPDATE,
    }) : null;
    if (isAuthenticated && (!voter || voter.pollVotingBlocked)) {
      await transaction.rollback();
      return { success: false, status: 403, message: 'Poll voting is restricted for this account.' };
    }

    if (votingIntention) {
      if (!canVoteInVotingIntention(voter)) {
        await transaction.rollback();
        return { success: false, status: 403, message: 'Επιβεβαιώστε το email σας ή συνδέστε λογαριασμό Google για να συμμετάσχετε.' };
      }
      accountVoterKey = votingIntentionVoterKey(poll.id, 'user', voter.id);
      googleId = voter.googleId;
      voterKey = googleId ? votingIntentionVoterKey(poll.id, 'google', googleId) : accountVoterKey;
      const identityVote = await PollVote.findOne({ where: { pollId, voterKey }, transaction });
      if (identityVote && identityVote.userId !== userId) {
        await transaction.rollback();
        return { success: false, status: 409, message: 'Αυτός ο λογαριασμός Google έχει ήδη χρησιμοποιηθεί σε αυτή την ψηφοφορία.' };
      }
    }

    if (isAuthenticated) {
      // Check if user already voted
      const existingVote = await PollVote.findOne({
        where: { pollId, userId },
        transaction
      });

      if (existingVote) {
        if (googleId && existingVote.voterKey !== voterKey && existingVote.voterKey !== accountVoterKey) {
          await transaction.rollback();
          return { success: false, status: 409, message: 'Χρησιμοποιήστε τον αρχικό λογαριασμό Google για να αλλάξετε την ψήφο σας.' };
        }
        // Update existing vote
        await existingVote.update({
          optionId: optionIdResult.value,
          identityVisibility: voteIdentityVisibility,
          ...(googleId ? { voterKey } : {})
        }, { transaction });
        vote = existingVote;
      } else {
        // Create new vote
        vote = await PollVote.create(
          {
            pollId,
            optionId: optionIdResult.value,
            userId,
            isAuthenticated: true,
            voterKey,
            sessionId: null,
            ipAddress: clientIp,
            identityVisibility: voteIdentityVisibility
          },
          { transaction }
        );
      }
    } else {
      // Unauthenticated vote - track by IP address + User-Agent (device fingerprint)
      const existingVote = await PollVote.findOne({
        where: {
          pollId,
          userId: null,
          ipAddress: clientIp,
          userAgent
        },
        transaction
      });

      if (existingVote) {
        // Update existing vote from this device. Tag older untagged votes with this
        // browser's guest id, but never take over a vote another browser tagged.
        await existingVote.update({
          optionId: optionIdResult.value,
          identityVisibility: 'anonymous',
          ...(guestVoterId && !existingVote.sessionId ? { sessionId: guestVoterId } : {})
        }, { transaction });
        vote = existingVote;
      } else {
        // Create new vote
        vote = await PollVote.create(
          {
            pollId,
            optionId: optionIdResult.value,
            userId: null,
            isAuthenticated: false,
            sessionId: guestVoterId || null,
            ipAddress: clientIp,
            userAgent,
            identityVisibility: 'anonymous'
          },
          { transaction }
        );
      }
    }

    await transaction.commit();

    // Fetch updated vote counts
    const includeBreakdown = canShowGuestVoteBreakdown(poll, userId ? { id: userId, role: userRole } : null, true);
    const counts = await getPollVoteCounts(poll, includeBreakdown);

    return {
      success: true,
      data: {
        voteId: vote.id,
        optionId: vote.optionId,
        identityVisibility: vote.identityVisibility,
        ...counts,
        voteCounts: !userId && poll.resultsVisibility === 'after_deadline' ? {} : counts.voteCounts
      }
    };
  } catch (error) {
    if (transaction && !transaction.finished) {
      await transaction.rollback();
    }
    console.error('Error voting on poll:', error);
    if (error.name === 'SequelizeUniqueConstraintError') {
      return { success: false, status: 409, message: 'Η ψήφος έχει ήδη καταχωριστεί. Ανανεώστε τη σελίδα.' };
    }
    return {
      success: false,
      status: 500,
      message: 'Failed to record vote.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Add a user-contributed option to a poll.
 * @param {number|string} pollId
 * @param {number} userId - authenticated user's ID
 * @param {object} optionData - { text, photoUrl, linkUrl, displayText, answerType }
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const addPollOption = async (pollId, userId, optionData) => {
  try {
    const { text, photoUrl, linkUrl, displayText, answerType, color, mediaAssetId } = optionData;
    const optionUser = await User.findByPk(userId, { attributes: ['id', 'role'] });
    const optionUserRole = optionUser?.role || 'viewer';

    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: PollOption,
          as: 'options'
        }
      ]
    });

    if (!poll) {
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    // Check if poll allows user contributions
    if (!poll.allowUserContributions) {
      return {
        success: false,
        status: 403,
        message: 'This poll does not allow user-contributed options.'
      };
    }

    // Check if poll is active
    if (poll.status !== 'active') {
      return { success: false, status: 400, message: 'Cannot add options to an inactive poll.' };
    }

    // Validate based on poll type
    const newOptionData = {
      pollId,
      addedByUserId: userId,
      order: poll.options.length,
      color: (poll.useCustomColors && color) ? color : null
    };

    if (poll.type === 'simple') {
      const textResult = normalizeRequiredText(
        text,
        'Option text',
        OPTION_TEXT_MIN_LENGTH,
        OPTION_TEXT_MAX_LENGTH
      );
      if (textResult.error) {
        return { success: false, status: 400, message: textResult.error };
      }
      newOptionData.text = textResult.value;
    } else {
      // Complex poll - answerType is optional
      let answerTypeValue = null;
      if (answerType) {
        const answerTypeResult = normalizeEnum(answerType, ANSWER_TYPES, 'Answer type');
        if (answerTypeResult.error) {
          return { success: false, status: 400, message: answerTypeResult.error };
        }
        answerTypeValue = answerTypeResult.value;
      }

      const mediaResolution = await resolvePollOptionMedia({ mediaAssetId, photoUrl }, userId, optionUserRole);
      if (mediaResolution.error) {
        return { success: false, status: 400, message: mediaResolution.error };
      }

      newOptionData.text = text || null;
      newOptionData.mediaAssetId = mediaResolution.mediaAssetId;
      newOptionData.photoUrl = mediaResolution.photoUrl;
      newOptionData.linkUrl = linkUrl || null;
      newOptionData.displayText = displayText || null;
      newOptionData.answerType = answerTypeValue;
    }

    const option = await PollOption.create(newOptionData);

    return { success: true, data: option };
  } catch (error) {
    console.error('Error adding poll option:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to add option.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get poll results.
 * @param {number|string} pollId
 * @param {object|null} user - plain user object { id, role } or null
 * @param {string} clientIp
 * @param {string} userAgent
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const getResults = async (pollId, user, clientIp, userAgent) => {
  try {
    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        },
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
          include: [
            {
              model: PollVote,
              as: 'votes',
              attributes: ['id', 'isAuthenticated', 'createdAt', 'identityVisibility'],
              include: [
                {
                  model: User,
                  as: 'user',
                  attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'homeLocationId'],
                  required: false
                }
              ]
            }
          ]
        }
      ],
      order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC']]
    });

    if (!poll) {
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    if (poll.visibility === 'private' && !isOrgScopedPrivatePoll(poll) && !user) {
      return { success: false, status: 403, message: 'Access denied. This poll is private.' };
    }
    if (poll.visibility === 'locals_only') {
      if (!user) {
        return {
          success: false,
          status: 403,
          message: 'Access denied. Authentication required for local polls.'
        };
      }
      if (user.role !== 'admin') {
        const localsOnlyIds = await getLocalsOnlyLocationIds(user);
        if (
          localsOnlyIds !== 'all'
          && (!poll.locationId || !localsOnlyIds.includes(poll.locationId))
        ) {
          return {
            success: false,
            status: 403,
            message: 'Access denied. This poll is restricted to local members.'
          };
        }
      }
    }

    // Org-scoped membership visibility check
    if (isOrgScopedPrivatePoll(poll)) {
      // 'private' for org polls means members_only — already handled by org controller for org-fetched polls,
      // but direct /api/polls/:id access also needs guarding
      if (!user) {
        return { success: false, status: 401, message: 'Authentication required to view this poll.' };
      }
      if (user.role !== 'admin') {
        const isMember = await hasActiveOrgMembership(poll.organizationId, user.id);
        if (!isMember) {
          return { success: false, status: 403, message: 'Access denied. This poll is restricted to organization members.' };
        }
      }
    }

    // Check results visibility rules
    const canViewResults = () => {
      if (poll.resultsVisibility === 'always') {
        return true;
      }

      if (poll.resultsVisibility === 'after_vote') {
        // Check if user has voted
        if (user) {
          return PollVote.findOne({
            where: { pollId, userId: user.id }
          }).then(vote => !!vote);
        } else {
          // Check vote for unauthenticated users by IP address + User-Agent.
          // userId is always null for unauthenticated votes (see vote creation logic),
          // so including it ensures we never match an authenticated user's vote.
          return PollVote.findOne({
            where: { pollId, userId: null, ipAddress: clientIp, userAgent }
          }).then(vote => !!vote);
        }
      }

      if (poll.resultsVisibility === 'after_deadline') {
        if (poll.deadline) {
          return new Date(poll.deadline) < new Date();
        }
        return poll.status !== 'active';
      }

      return false;
    };

    const hasAccess = await canViewResults();

    if (!hasAccess) {
      return { success: false, status: 403, message: 'Results are not yet available for viewing.' };
    }

    // Calculate statistics
    const pollData = poll.toJSON();
    const localCounts = poll.locationId && supportsGuestBreakdown(poll)
      ? await localVoteCountsFor([pollData]) : null;
    const totalVotes = pollData.options.reduce(
      (sum, opt) => sum + (opt.votes ? opt.votes.length : 0),
      0
    );

    pollData.options = pollData.options.map(option => {
      const voteCount = option.votes ? option.votes.length : 0;
      const authenticatedVotes = option.votes
        ? option.votes.filter(v => v.isAuthenticated).length
        : 0;
      const unauthenticatedVotes = voteCount - authenticatedVotes;
      const percentage = totalVotes > 0 ? ((voteCount / totalVotes) * 100).toFixed(2) : 0;
      const publicVoters = (option.votes || [])
        .filter(v => v.identityVisibility === 'public' && v.user)
        .map(v => serializePublicVoter(v.user));

      return {
        id: option.id,
        text: option.text,
        mediaAssetId: option.mediaAssetId || null,
        photoUrl: option.photoUrl,
        linkUrl: option.linkUrl,
        displayText: option.displayText,
        answerType: option.answerType,
        order: option.order,
        color: option.color || null,
        voteCount,
        authenticatedVotes,
        unauthenticatedVotes,
        ...(localCounts && { localVotes: localCounts[option.id] }),
        publicVoterCount: publicVoters.length,
        publicVoters,
        percentage: parseFloat(percentage)
      };
    });

    const totalAuthenticatedVotes = pollData.options.reduce(
      (sum, opt) => sum + opt.authenticatedVotes,
      0
    );
    const totalUnauthenticatedVotes = pollData.options.reduce(
      (sum, opt) => sum + opt.unauthenticatedVotes,
      0
    );

    const responseCreator = shouldHideCreator(poll, user) ? null : poll.creator;

    return {
      success: true,
      data: {
        poll: {
          id: poll.id,
          title: poll.title,
          description: poll.description,
          type: poll.type,
          status: poll.status,
          deadline: poll.deadline,
          useCustomColors: poll.useCustomColors,
          creator: responseCreator
        },
        results: {
          options: pollData.options,
          totalVotes,
          totalAuthenticatedVotes,
          totalUnauthenticatedVotes,
          ...(localCounts && { totalLocalVotes: Object.values(localCounts).reduce((sum, n) => sum + n, 0) })
        }
      }
    };
  } catch (error) {
    console.error('Error fetching poll results:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to fetch poll results.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get polls that the authenticated user has voted in.
 * @param {number} userId
 * @param {number|string} page
 * @param {number|string} limit
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const getMyVotedPolls = async (userId, page, limit) => {
  try {
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    if (isNaN(pageNum) || pageNum < 1) {
      return { success: false, status: 400, message: 'Invalid page number.' };
    }
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      return { success: false, status: 400, message: 'Limit must be between 1 and 100.' };
    }

    const offset = (pageNum - 1) * limitNum;

    // Find all votes by this user
    const { count, rows: votes } = await PollVote.findAndCountAll({
      where: { userId },
      include: [
        {
          model: Poll,
          as: 'poll',
          include: [
            {
              model: User,
              as: 'creator',
              attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
            },
            {
              model: PollOption,
              as: 'options',
              attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
              include: [
                {
                  model: PollVote,
                  as: 'votes',
                  attributes: ['id']
                }
              ]
            }
          ]
        },
        {
          model: PollOption,
          as: 'option',
          attributes: ['id', 'text']
        }
      ],
      limit: limitNum,
      offset,
      order: [['createdAt', 'DESC']]
    });

    // user object needed for shouldHideCreator — build minimal user object
    const userObj = { id: userId };

    const data = votes.map(vote => {
      const pollData = vote.poll ? vote.poll.toJSON() : null;
      if (pollData) {
        pollData.options = pollData.options.map(option => ({
          ...option,
          voteCount: option.votes ? option.votes.length : 0,
          votes: undefined
        }));
        pollData.totalVotes = pollData.options.reduce((sum, opt) => sum + opt.voteCount, 0);
      }
      return {
        voteId: vote.id,
        optionId: vote.optionId,
        votedOption: vote.option ? { id: vote.option.id, text: vote.option.text } : null,
        votedAt: vote.createdAt,
        poll: pollData ? sanitizePoll(pollData, userObj) : null
      };
    });

    return {
      success: true,
      data: {
        votes: data,
        pagination: {
          currentPage: pageNum,
          totalPages: Math.ceil(count / limitNum),
          totalItems: count,
          itemsPerPage: limitNum
        }
      }
    };
  } catch (error) {
    console.error('Error fetching voted polls:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to fetch voted polls.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Export auditable poll data (creator / admin only).
 * @param {number|string} pollId
 * @param {number} userId
 * @param {string} userRole
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object, error?: string}>}
 */
const exportPoll = async (pollId, userId, userRole) => {
  try {
    const poll = await Poll.findByPk(pollId, {
      include: [
        {
          model: PollOption,
          as: 'options',
          attributes: ['id', 'text', 'mediaAssetId', 'photoUrl', 'linkUrl', 'displayText', 'answerType', 'order', 'color'],
          include: [
            {
              model: PollVote,
              as: 'votes',
              attributes: ['id', 'userId', 'isAuthenticated', 'identityVisibility', 'createdAt', 'updatedAt']
            }
          ]
        }
      ],
      order: [[{ model: PollOption, as: 'options' }, 'order', 'ASC']]
    });

    if (!poll) {
      return { success: false, status: 404, message: 'Poll not found.' };
    }

    // Access control: creator or admin only (same as edit rights)
    if (poll.creatorId !== userId && userRole !== 'admin') {
      return {
        success: false,
        status: 403,
        message: 'Access denied. Only the poll creator or admin can export poll data.'
      };
    }

    const pollData = poll.toJSON();

    const options = pollData.options.map(option => {
      const votes = (option.votes || []).map(vote => ({
        vote_id: vote.id,
        voter_ref: vote.userId ? computeVoterRef(poll.id, vote.userId) : null,
        is_authenticated: vote.isAuthenticated,
        identity_visibility: vote.identityVisibility,
        voted_at: vote.updatedAt || vote.createdAt
      }));

      return {
        id: option.id,
        text: option.text,
        mediaAssetId: option.mediaAssetId || null,
        photoUrl: option.photoUrl || null,
        linkUrl: option.linkUrl || null,
        displayText: option.displayText || null,
        answerType: option.answerType || null,
        order: option.order,
        vote_count: votes.length,
        votes
      };
    });

    const totalVotes = options.reduce((sum, opt) => sum + opt.vote_count, 0);

    return {
      success: true,
      data: {
        exported_at: new Date().toISOString(),
        poll: {
          id: poll.id,
          title: poll.title,
          description: poll.description,
          type: poll.type,
          status: poll.status,
          deadline: poll.deadline,
          createdAt: poll.createdAt,
          updatedAt: poll.updatedAt
        },
        summary: {
          totalVotes,
          totalOptions: options.length
        },
        options
      }
    };
  } catch (error) {
    console.error('Error exporting poll data:', error);
    return {
      success: false,
      status: 500,
      message: 'Failed to export poll data.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Get poll counts grouped by category.
 * @param {object} queryParams - { status }
 * @returns {Promise<{success: boolean, data?: object, status?: number, message?: string}>}
 */
const getCategoryCounts = async (queryParams = {}) => {
  try {
    const { status = 'active' } = queryParams;

    const where = { category: { [Op.ne]: null } };
    if (status) where.status = status;

    const rows = await Poll.findAll({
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

    return { success: true, data: { counts } };
  } catch (error) {
    console.error('Get poll category counts error:', error);
    return { success: false, status: 500, message: 'Error fetching poll category counts.' };
  }
};

module.exports = {
  getPollVoteCounts,
  // Constants (exported for use in controller or tests if needed)
  POLL_TYPES,
  POLL_VISIBILITIES,
  VOTE_RESTRICTIONS,
  RESULTS_VISIBILITIES,
  POLL_STATUSES,
  ANSWER_TYPES,

  // Helpers
  getPollAccessError,
  computeVoterRef,
  shouldHideCreator,
  sanitizePoll,

  // Service functions
  createPoll,
  getAllPolls,
  getPollById,
  updatePoll,
  deletePoll,
  votePoll,
  addPollOption,
  getResults,
  getMyVotedPolls,
  exportPoll,
  getCategoryCounts
};
