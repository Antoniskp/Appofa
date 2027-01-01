const { logFailure } = require('../utils/logFailure');
const { Op } = require('sequelize');
const projectFiles = require('../services/projectCommentFiles');
const { MunicipalProject, CommentFile, Comment, User, Article, Poll, CivicQuestion, Location, OrganizationPosition, PositionRevision, sequelize } = require('../models');
const { recordAdminActivity } = require('../services/adminActivityService');
const badgeService = require('../services/badgeService');
const notificationService = require('../services/notificationService');
const { canViewArticle } = require('../services/articleService');
const { getPollAccessError } = require('../services/pollService');
const { canViewQuestion } = require('../services/civicQuestionService');
const { canViewProfile, isValidProfileVisibility, VALID_PROFILE_VISIBILITY } = require('../utils/profileVisibility');

const MAX_DEPTH = 5;
const PAGE_SIZE = 20;
const ENTITY_TYPES = ['article', 'poll', 'user_profile', 'civic_question', 'location', 'position', 'project'];
const AUTHOR_INCLUDE = { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] };
const COMMENT_INCLUDE = [AUTHOR_INCLUDE, { model: User, as: 'moderator', attributes: ['id', 'username'] }];

/**
 * Fetch entity settings (commentsEnabled, commentsLocked) and owner for a given entity.
 * Returns null if the entity is not found.
 */
async function getEntitySettings(entityType, entityId) {
  if (entityType === 'project') {
    const entity = await MunicipalProject.findOne({ where: { id: entityId, isPublished: true }, attributes: ['id', 'locationId'] });
    return entity && { entity, ownerId: null, enabled: true, locked: false };
  }
  if (entityType === 'position') {
    const entity = await OrganizationPosition.findOne({
      attributes: ['id', 'organizationId'],
      where: { id: entityId, status: 'active' },
      include: [{ model: PositionRevision, as: 'revisions', required: true, attributes: [], where: { status: 'published' } }],
    });
    if (!entity) return null;
    return { entity, ownerId: null, enabled: true, locked: false };
  }
  if (entityType === 'article') {
    const entity = await Article.findByPk(entityId, {
      attributes: ['id', 'title', 'authorId', 'type', 'status', 'newsApprovedAt', 'commentsEnabled', 'commentsLocked'],
    });
    if (!entity) return null;
    return { entity, ownerId: entity.authorId, enabled: entity.commentsEnabled, locked: entity.commentsLocked };
  } else if (entityType === 'poll') {
    const entity = await Poll.findByPk(entityId, {
      attributes: ['id', 'title', 'creatorId', 'visibility', 'locationId', 'organizationId', 'localAudience', 'requireModeratorVerification', 'commentsEnabled', 'commentsLocked'],
    });
    if (!entity) return null;
    return { entity, ownerId: entity.creatorId, enabled: entity.commentsEnabled, locked: entity.commentsLocked };
  } else if (entityType === 'user_profile') {
    const entity = await User.findByPk(entityId, {
      attributes: ['id', 'username', 'profileVisibility', 'profileCommentsEnabled', 'profileCommentsLocked']
    });
    if (!entity) return null;
    return { entity, ownerId: entity.id, enabled: entity.profileCommentsEnabled, locked: entity.profileCommentsLocked };
  } else if (entityType === 'civic_question') {
    const entity = await CivicQuestion.findByPk(entityId, {
      attributes: ['id', 'title', 'creatorId', 'visibility', 'locationId', 'localAudience', 'requireModeratorVerification', 'commentsEnabled', 'commentsLocked'],
    });
    if (!entity) return null;
    return { entity, ownerId: entity.creatorId, enabled: entity.commentsEnabled, locked: entity.commentsLocked };
  } else if (entityType === 'location') {
    const entity = await Location.findByPk(entityId, { attributes: ['id', 'slug'] });
    if (!entity) return null;
    return { entity, ownerId: null, enabled: true, locked: false };
  }
  return null;
}

const isAdminOrModerator = (user) => ['admin', 'moderator'].includes(user?.role);

async function canViewThread(entityType, entity, user) {
  switch (entityType) {
    case 'article':
      return canViewArticle(entity, user);
    case 'poll':
      return !await getPollAccessError(entity, user);
    case 'civic_question':
      return canViewQuestion(entity, user);
    case 'user_profile':
      return canViewProfile({
        profileVisibility: entity.profileVisibility,
        isAuthenticated: !!user,
        isOwner: user?.id === entity.id,
        isPrivileged: isAdminOrModerator(user),
      });
    case 'position':
      try {
        await require('../services/positionService').access(entity.organizationId, user);
        return true;
      } catch (error) {
        if (error.status === 404) return false;
        throw error;
      }
    default:
      return true;
  }
}

function parseId(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 && parsed <= 2147483647 ? parsed : null;
}

function commentError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function traceThread(comment, thread, transaction) {
  let node = comment;
  for (let depth = 1; node && depth <= MAX_DEPTH; depth++) {
    if (node.parentId === null) return { rootId: node.id, depth };
    node = await Comment.findOne({
      attributes: ['id', 'parentId'],
      where: { ...thread, id: node.parentId },
      transaction,
    });
  }
  return null;
}

function serializeComment(comment, user) {
  const data = comment.toJSON();
  if (data.status === 'deleted') {
    return {
      id: data.id, entityType: data.entityType, entityId: data.entityId,
      parentId: data.parentId, status: data.status, body: null,
    };
  }
  if (data.status === 'hidden') {
    data.attachments = null;
    if (!isAdminOrModerator(user)) data.body = null;
  }
  return data;
}

async function getReplies(roots, thread) {
  let parents = roots;
  const replies = [];
  for (let depth = 1; depth < MAX_DEPTH && parents.length; depth++) {
    parents = await Comment.findAll({
      where: { ...thread, parentId: parents.map(comment => comment.id) },
      include: COMMENT_INCLUDE,
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
    });
    for (const reply of parents) replies.push(reply);
  }
  return replies;
}

async function notifyCommentParticipants(settings, comment, parent) {
  const { entityType, authorId } = comment;
  const ownerId = ['article', 'poll'].includes(entityType) ? settings.ownerId : null;
  const recipientIds = new Set([parent?.authorId, ownerId].filter(id => id && id !== authorId));
  await Promise.all([...recipientIds].map(async id => {
    const recipient = await User.findByPk(id, { attributes: ['id', 'role'] });
    if (recipient && await canViewThread(entityType, settings.entity, recipient)) {
      await notificationService.notifyNewComment(settings.entity, comment, id, id === parent?.authorId);
    }
  }));
}

async function setCommentVisibility(req, res, status) {
  const hidden = status === 'hidden';
  try {
    const comment = await Comment.findByPk(parseId(req.params.id));
    if (!comment || comment.status === 'deleted') throw commentError(404, 'Comment not found.');

    const settings = await getEntitySettings(comment.entityType, comment.entityId);
    const canRead = settings && await canViewThread(comment.entityType, settings.entity, req.user);
    if (!isAdminOrModerator(req.user) && (!canRead || settings.ownerId !== req.user.id)) {
      throw commentError(403, 'Insufficient permissions.');
    }

    const values = hidden
      ? { status, moderatedByUserId: req.user.id, moderatedAt: new Date() }
      : { status, moderatedByUserId: null, moderatedAt: null, moderationReason: null };
    const [updated] = await Comment.update(values, { where: { id: comment.id, status: { [Op.ne]: 'deleted' } } });
    if (!updated) throw commentError(404, 'Comment not found.');
    comment.set(values);
    return res.json({
      success: true,
      message: hidden ? 'Comment hidden.' : 'Comment unhidden.',
      data: { comment: canRead && settings.enabled ? serializeComment(comment, req.user) : null },
    });
  } catch (error) {
    if ([403, 404].includes(error.status)) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    logFailure('Comment visibility error:', error);
    return res.status(500).json({ success: false, message: 'Error updating comment visibility.' });
  }
}

const commentController = {
  /**
   * GET /api/comments?entityType=&entityId=&before=&targetId=
   * Returns a page of roots with their replies, plus the linked branch if needed.
   */
  getComments: async (req, res) => {
    try {
      res.set('Cache-Control', 'private, no-store');
      const { entityType, entityId, before, targetId } = req.query;

      if (!entityType || !entityId) {
        return res.status(400).json({ success: false, message: 'entityType and entityId are required.' });
      }

      if (!ENTITY_TYPES.includes(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid entityType.' });
      }

      const parsedEntityId = parseId(entityId);
      if (!parsedEntityId) {
        return res.status(400).json({ success: false, message: 'Invalid entityId.' });
      }

      const cursor = before === undefined ? null : parseId(before);
      const target = targetId === undefined ? null : parseId(targetId);
      if ((before !== undefined && !cursor) || (targetId !== undefined && !target)) {
        return res.status(400).json({ success: false, message: 'Invalid comment cursor or target.' });
      }

      const settings = await getEntitySettings(entityType, parsedEntityId);
      if (!settings || !await canViewThread(entityType, settings.entity, req.user)) {
        return res.status(404).json({ success: false, message: 'Entity not found.' });
      }
      const permissions = { enabled: settings.enabled, locked: settings.locked };
      if (!settings.enabled) {
        return res.json({ success: true, data: { comments: [], totalCount: 0, nextCursor: null, permissions } });
      }

      const thread = { entityType, entityId: parsedEntityId };
      const [roots, totalCount, targetComment] = await Promise.all([
        Comment.findAll({
          where: { ...thread, parentId: null, ...(cursor && { id: { [Op.lt]: cursor } }) },
          include: COMMENT_INCLUDE,
          order: [['id', 'DESC']],
          limit: PAGE_SIZE + 1,
        }),
        Comment.count({ where: { ...thread, status: { [Op.ne]: 'deleted' } } }),
        target && Comment.findOne({ where: { ...thread, id: target }, attributes: ['id', 'parentId'] }),
      ]);
      const nextCursor = roots.length > PAGE_SIZE ? roots[PAGE_SIZE - 1].id : null;
      if (nextCursor) roots.pop();

      const linkedBranch = await traceThread(targetComment, thread);
      if (linkedBranch && !roots.some(comment => comment.id === linkedBranch.rootId)) {
        const linkedRoot = await Comment.findOne({
          where: { ...thread, id: linkedBranch.rootId },
          include: COMMENT_INCLUDE,
        });
        if (linkedRoot) roots.push(linkedRoot);
      }
      const replies = await getReplies(roots, thread);
      const comments = roots.concat(replies).map(comment => serializeComment(comment, req.user));
      return res.json({ success: true, data: { comments, totalCount, nextCursor, permissions } });
    } catch (error) {
      logFailure('Get comments error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching comments.' });
    }
  },

  /**
   * POST /api/comments
   * Create a new comment on an entity.
   * Body: { entityType, entityId, parentId?, body }
   */
  createComment: async (req, res) => {
    try {
      const { entityType, entityId, parentId, body } = req.body;

      if (!ENTITY_TYPES.includes(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid entityType.' });
      }

      const parsedEntityId = parseId(entityId);
      if (!parsedEntityId) {
        return res.status(400).json({ success: false, message: 'Invalid entityId.' });
      }

      if (!body || typeof body !== 'string' || body.trim().length === 0) {
        return res.status(400).json({ success: false, message: 'Comment body is required.' });
      }

      if (body.trim().length > 10000) {
        return res.status(400).json({ success: false, message: 'Comment body too long.' });
      }

      // Verify entity exists and check comment settings
      const settings = await getEntitySettings(entityType, parsedEntityId);
      if (!settings || !await canViewThread(entityType, settings.entity, req.user)) {
        return res.status(404).json({ success: false, message: 'Entity not found.' });
      }
      if (!settings.enabled) {
        return res.status(403).json({ success: false, message: 'Comments are disabled for this entity.' });
      }
      if (settings.locked) {
        return res.status(403).json({ success: false, message: 'Comments are locked for this entity.' });
      }

      const thread = { entityType, entityId: parsedEntityId };
      const parsedParentId = parentId == null ? null : parseId(parentId);
      if (parentId != null && !parsedParentId) {
        return res.status(400).json({ success: false, message: 'Invalid parentId.' });
      }
      const values = {
        ...thread,
        authorId: req.user.id,
        parentId: parsedParentId,
        body: body.trim()
      };
      const files = req.files?.length ? await projectFiles.prepare(req.files, entityType) : [];
      if (files.length) values.attachments = files.map(file => file.metadata);
      let parent = null;
      const comment = await sequelize.transaction(async transaction => {
        if (parsedParentId) {
          // Deletion locks the same row before checking whether it has replies.
          parent = await Comment.findByPk(parsedParentId, { transaction, lock: transaction.LOCK.UPDATE });
          if (!parent || parent.status !== 'visible') throw commentError(404, 'Parent comment not found.');
          if (parent.entityType !== entityType || parent.entityId !== parsedEntityId) {
            throw commentError(400, 'Parent comment belongs to a different entity.');
          }
          const branch = await traceThread(parent, thread, transaction);
          if (!branch || branch.depth >= MAX_DEPTH) {
            throw commentError(400, `Maximum comment depth of ${MAX_DEPTH} exceeded.`);
          }
        }
        const record = await Comment.create(values, { transaction });
        for (const [slot, file] of files.entries()) {
          await CommentFile.create({ commentId: record.id, slot, data: file.data }, { transaction });
        }
        return record;
      });

      const created = await Comment.findByPk(comment.id, { include: [AUTHOR_INCLUDE] });

      badgeService.evaluate(req.user.id).catch(err => logFailure('Badge evaluation error:', err));
      notifyCommentParticipants(settings, comment, parent).catch(err => logFailure('Notification error:', err));

      return res.status(201).json({ success: true, message: 'Comment created successfully.', data: { comment: created } });
    } catch (error) {
      if ([400, 404, 503].includes(error.status)) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      logFailure('Create comment error:', error);
      return res.status(500).json({ success: false, message: 'Error creating comment.' });
    }
  },

  /**
   * PATCH /api/comments/:id/hide
   * Hide a comment (admin/moderator or entity owner).
   */
  hideComment: (req, res) => setCommentVisibility(req, res, 'hidden'),

  /**
   * PATCH /api/comments/:id/unhide
   * Restore a hidden comment to visible (admin/moderator or entity owner).
   */
  unhideComment: (req, res) => setCommentVisibility(req, res, 'visible'),

  /**
   * DELETE /api/comments/:id
   * Delete a comment (author, admin/moderator, or entity owner).
   * Clear the body and keep a placeholder if the comment has replies.
   */
  deleteComment: async (req, res) => {
    try {
      const comment = await Comment.findByPk(parseId(req.params.id));
      if (!comment || comment.status === 'deleted') return res.status(404).json({ success: false, message: 'Comment not found.' });

      const isAuthor = comment.authorId === req.user.id;
      const isMod = isAdminOrModerator(req.user);

      if (!isAuthor && !isMod) {
        const settings = await getEntitySettings(comment.entityType, comment.entityId);
        if (!settings || settings.ownerId !== req.user.id) {
          return res.status(403).json({ success: false, message: 'Insufficient permissions.' });
        }
      }

      const placeholder = await sequelize.transaction(async transaction => {
        const target = await Comment.findByPk(comment.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!target || target.status === 'deleted') throw commentError(404, 'Comment not found.');

        const reply = await Comment.findOne({ where: { parentId: target.id }, attributes: ['id'], transaction });
        if (target.attachments) await CommentFile.destroy({ where: { commentId: target.id }, transaction });
        if (reply) {
          await target.update({
            attachments: null,
            status: 'deleted', body: '', moderatedByUserId: null, moderatedAt: null, moderationReason: null,
          }, { transaction });
        } else {
          await target.destroy({ transaction });
        }
        if (isMod) {
          await recordAdminActivity(req.user, 'comment_removed', comment.id, {}, transaction);
        }
        return reply ? serializeComment(target, req.user) : null;
      });
      return res.json({ success: true, message: 'Comment deleted.', data: { comment: placeholder } });
    } catch (error) {
      if (error.status === 404) return res.status(404).json({ success: false, message: error.message });
      logFailure('Delete comment error:', error);
      return res.status(500).json({ success: false, message: 'Error deleting comment.' });
    }
  },

  /**
   * PATCH /api/articles/:id/comment-settings
   * Update commentsEnabled / commentsLocked for an article.
   * Allowed: article author, admin, or editor.
   */
  updateArticleCommentSettings: async (req, res) => {
    try {
      const { id } = req.params;
      const article = await Article.findByPk(id);
      if (!article) return res.status(404).json({ success: false, message: 'Article not found.' });

      const isOwner = article.authorId === req.user.id;
      const isPrivileged = isAdminOrModerator(req.user) || req.user.role === 'editor';
      if (!isOwner && !isPrivileged) {
        return res.status(403).json({ success: false, message: 'Insufficient permissions.' });
      }

      const updates = {};
      if (typeof req.body.commentsEnabled === 'boolean') updates.commentsEnabled = req.body.commentsEnabled;
      if (typeof req.body.commentsLocked === 'boolean') updates.commentsLocked = req.body.commentsLocked;

      await article.update(updates);
      return res.json({
        success: true,
        message: 'Comment settings updated.',
        data: { commentsEnabled: article.commentsEnabled, commentsLocked: article.commentsLocked }
      });
    } catch (error) {
      logFailure('Update article comment settings error:', error);
      return res.status(500).json({ success: false, message: 'Error updating comment settings.' });
    }
  },

  /**
   * PATCH /api/polls/:id/comment-settings
   * Update commentsEnabled / commentsLocked for a poll.
   * Allowed: poll creator or admin/moderator.
   */
  updatePollCommentSettings: async (req, res) => {
    try {
      const { id } = req.params;
      const poll = await Poll.findByPk(id);
      if (!poll) return res.status(404).json({ success: false, message: 'Poll not found.' });

      const isOwner = poll.creatorId === req.user.id;
      if (!isOwner && !isAdminOrModerator(req.user)) {
        return res.status(403).json({ success: false, message: 'Insufficient permissions.' });
      }

      const updates = {};
      if (typeof req.body.commentsEnabled === 'boolean') updates.commentsEnabled = req.body.commentsEnabled;
      if (typeof req.body.commentsLocked === 'boolean') updates.commentsLocked = req.body.commentsLocked;

      await poll.update(updates);
      return res.json({
        success: true,
        message: 'Comment settings updated.',
        data: { commentsEnabled: poll.commentsEnabled, commentsLocked: poll.commentsLocked }
      });
    } catch (error) {
      logFailure('Update poll comment settings error:', error);
      return res.status(500).json({ success: false, message: 'Error updating comment settings.' });
    }
  },

  /**
   * PATCH /api/users/:id/profile-comment-settings
   * Update profileCommentsEnabled / profileCommentsLocked for a user profile.
   * Allowed: the user themselves or admin/moderator.
   */
  updateUserProfileCommentSettings: async (req, res) => {
    try {
      const { id } = req.params;
      const parsedId = parseInt(id, 10);
      if (isNaN(parsedId)) {
        return res.status(400).json({ success: false, message: 'Invalid user id.' });
      }

      if (parsedId !== req.user.id && !isAdminOrModerator(req.user)) {
        return res.status(403).json({ success: false, message: 'Insufficient permissions.' });
      }

      const user = await User.findByPk(parsedId);
      if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

      const updates = {};
      if (typeof req.body.profileCommentsEnabled === 'boolean') updates.profileCommentsEnabled = req.body.profileCommentsEnabled;
      if (typeof req.body.profileCommentsLocked === 'boolean') updates.profileCommentsLocked = req.body.profileCommentsLocked;
      if (req.body.profileVisibility !== undefined) {
        const normalizedVisibility = String(req.body.profileVisibility || '').trim().toLowerCase();
        if (!isValidProfileVisibility(normalizedVisibility)) {
          return res.status(400).json({
            success: false,
            message: `profileVisibility must be one of: ${VALID_PROFILE_VISIBILITY.join(', ')}.`,
          });
        }
        updates.profileVisibility = normalizedVisibility;
      }

      await user.update(updates);
      return res.json({
        success: true,
        message: 'Profile settings updated.',
        data: {
          profileCommentsEnabled: user.profileCommentsEnabled,
          profileCommentsLocked: user.profileCommentsLocked,
          profileVisibility: user.profileVisibility
        }
      });
    } catch (error) {
      logFailure('Update user profile comment settings error:', error);
      return res.status(500).json({ success: false, message: 'Error updating profile comment settings.' });
    }
  }
};

module.exports = commentController;
