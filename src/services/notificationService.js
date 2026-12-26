const { Notification, User, UserLocationRole, sequelize } = require('../models');
const { recordAdminActivity } = require('./adminActivityService');
const { Op } = require('sequelize');
const { getAncestorLocationIds } = require('../utils/locationUtils');
const pushService = require('./pushService');

// ── Core creation ──────────────────────────────────────────────────────────

/**
 * Create a single notification. Never notifies the actor about their own action.
 */
async function createNotification({
  userId,
  actorId = null,
  type,
  entityType = null,
  entityId = null,
  title,
  body = null,
  actionUrl = null,
  metadata = null
}) {
  // Never notify yourself
  if (actorId && actorId === userId) return null;

  // Check user's notification preferences (fail-open: if lookup fails, proceed)
  try {
    const user = await User.findByPk(userId, { attributes: ['notificationPreferences'] });
    if (user?.notificationPreferences?.[type] === false) return null;
  } catch { /* fail-open: proceed with creation */ }

  const notification = await Notification.create({
    userId, actorId, type, entityType, entityId,
    title, body, actionUrl, metadata
  });

  // Fire-and-forget Web Push so the Home Screen badge updates immediately
  // even when the app is not open.  Wrapped in setImmediate so it executes
  // after the Notification row is fully committed.  Failures are logged but
  // never surface to the caller to avoid breaking notification creation.
  setImmediate(() => {
    pushService.getUnreadCount(userId).then((unreadCount) => {
      return pushService.sendPushToUser(userId, {
        title,
        body: body || '',
        unreadCount,
        url: actionUrl || '/notifications',
      });
    }).then((result) => {
      console.log('[notificationService] push delivery result', { userId, type, result });
    }).catch((err) => {
      console.error('[notificationService] push delivery failed for user', userId, err.message);
    });
  });

  return notification;
}

/**
 * Bulk-create notifications for multiple recipients (e.g. broadcast to followers).
 * Automatically excludes the actor from the recipient list.
 */
/**
 * Fire-and-forget Web Push fan-out to a list of recipients.
 * Called after bulk DB inserts so the DB write is not delayed.
 * Failures per-user are logged but never surface to the caller.
 *
 * @param {number[]} userIds
 * @param {{ title: string, body?: string, actionUrl?: string }} payload
 */
function _fanOutPush(userIds, payload) {
  setImmediate(() => {
    for (const userId of userIds) {
      pushService.getUnreadCount(userId).then((unreadCount) => {
        return pushService.sendPushToUser(userId, {
          title: payload.title,
          body: payload.body || '',
          unreadCount,
          url: payload.actionUrl || '/notifications',
        });
      }).then((result) => {
        console.log('[notificationService] push fan-out result', { userId, result });
      }).catch((err) => {
        console.error('[notificationService] push delivery failed for user', userId, err.message);
      });
    }
  });
}

async function notifyMany(userIds, payload, transaction) {
  const unique = [...new Set(userIds)].filter(id => id !== payload.actorId);
  if (!unique.length) return [];
  const results = await Notification.bulkCreate(unique.map(userId => ({ ...payload, userId })), { transaction });

  // Fire-and-forget Web Push to each recipient so closed-app badges update.
  if (transaction) transaction.afterCommit(() => _fanOutPush(unique, payload));
  else _fanOutPush(unique, payload);

  return results;
}

// ── Convenience helpers ────────────────────────────────────────────────────

function registrationNotification(userId, title) {
  return {
    type: 'user_registered',
    actorId: userId,
    entityType: 'user',
    entityId: userId,
    title,
    actionUrl: `/admin/users?userId=${userId}`,
  };
}

async function notifyNewRegistration(user) {
  try {
    const admins = await User.findAll({ where: { role: 'admin', claimStatus: null }, attributes: ['id'] });
    await notifyMany(admins.map(admin => admin.id), registrationNotification(user.id, 'New user registered'));
  } catch (error) {
    console.error('[notificationService] Could not notify admins about registration', user.id, error.name);
  }
}

async function notifyRegistrationArea(user) {
  if (!user.registrationAreaPending || !user.homeLocationId) return;

  try {
    const locationIds = await getAncestorLocationIds(user.homeLocationId, true);
    const assignments = await UserLocationRole.findAll({
      where: { roleKey: 'moderator', locationId: { [Op.in]: locationIds } },
      attributes: ['userId'],
      include: [{ model: User, as: 'user', attributes: [], where: { role: 'moderator', claimStatus: null } }],
    });

    await sequelize.transaction(async transaction => {
      // Claim the first saved location once, including simultaneous profile saves.
      const [claimed] = await User.update({ registrationAreaPending: false }, {
        where: { id: user.id, homeLocationId: user.homeLocationId, registrationAreaPending: true },
        transaction,
        silent: true,
      });
      if (!claimed) return;
      await notifyMany(
        assignments.map(assignment => assignment.userId),
        registrationNotification(user.id, 'New user in your area'),
        transaction
      );
    });
  } catch (error) {
    console.error('[notificationService] Could not notify area moderators about registration', user.id, error.name);
  }
}

/**
 * Called when an admin approves a news article.
 */
async function notifyArticleApproved(article) {
  return createNotification({
    userId: article.authorId,
    type: 'article_approved',
    entityType: 'article',
    entityId: article.id,
    title: 'Your article was approved',
    body: `"${article.title}" is now published.`,
    actionUrl: `/articles/${article.id}`,
    metadata: { articleTitle: article.title }
  });
}

/**
 * Notify a content owner or the author of the comment being replied to.
 */
async function notifyNewComment(entity, comment, userId, isReply) {
  const sections = {
    article: entity.type === 'news' ? 'news' : 'articles',
    poll: 'polls',
    civic_question: 'civic-questions',
    position: 'positions',
    user_profile: 'users',
    location: 'locations',
    project: `locations/${entity.locationId}/projects`,
  };
  const identifier = entity.username || entity.slug || entity.id;
  return createNotification({
    userId,
    actorId: comment.authorId,
    type: 'article_commented',
    entityType: 'comment',
    entityId: comment.id,
    title: isReply ? 'Νέα απάντηση στο σχόλιό σου' : 'Νέο σχόλιο στο περιεχόμενό σου',
    body: isReply ? null : `Κάποιος σχολίασε "${entity.title}"`,
    actionUrl: `/${sections[comment.entityType]}/${encodeURIComponent(identifier)}#comment-${comment.id}`,
    metadata: entity.title ? { entityTitle: entity.title } : null,
  });
}

/**
 * Called when a user follows another user.
 */
async function notifyNewFollower(followedUserId, followerUserId) {
  return createNotification({
    userId: followedUserId,
    actorId: followerUserId,
    type: 'new_follower',
    entityType: 'user',
    entityId: followerUserId,
    title: 'You have a new follower',
    actionUrl: `/profile/${followerUserId}`
  });
}

/**
 * Called from badgeService after awarding a badge.
 * Accepts the badge shape produced by badgeService.evaluate(): { slug, tier, name, label }
 */
async function notifyBadgeEarned(userId, badge) {
  return createNotification({
    userId,
    type: 'badge_earned',
    entityType: 'badge',
    title: `You earned the "${badge.name}" badge!`,
    body: badge.label || null,
    actionUrl: `/profile#skills`,
    metadata: { badgeName: badge.name, badgeSlug: badge.slug, tier: badge.tier }
  });
}

/**
 * Called when an endorsement is given.
 */
async function notifyEndorsement(endorsedUserId, endorserUserId) {
  return createNotification({
    userId: endorsedUserId,
    actorId: endorserUserId,
    type: 'endorsement_received',
    entityType: 'user',
    entityId: endorserUserId,
    title: 'You received an endorsement',
    actionUrl: `/profile/${endorsedUserId}`
  });
}

async function notifyOrgInvite(targetUserId, actorUserId, organization) {
  return createNotification({
    userId: targetUserId,
    actorId: actorUserId,
    type: 'org_invite_received',
    entityType: 'user',
    entityId: organization.id,
    title: `You were invited to join ${organization.name}`,
    actionUrl: `/organizations/${organization.slug}`,
    metadata: { organizationId: organization.id, organizationName: organization.name },
  });
}

async function notifyOrgJoinApproved(targetUserId, organization) {
  return createNotification({
    userId: targetUserId,
    type: 'org_join_approved',
    entityType: 'user',
    entityId: organization.id,
    title: `Your request to join ${organization.name} was approved`,
    actionUrl: `/organizations/${organization.slug}`,
    metadata: { organizationId: organization.id, organizationName: organization.name },
  });
}

async function notifyOrgMemberRemoved(targetUserId, actorUserId, organization) {
  return createNotification({
    userId: targetUserId,
    actorId: actorUserId,
    type: 'org_member_removed',
    entityType: 'user',
    entityId: organization.id,
    title: `You were removed from ${organization.name}`,
    actionUrl: `/organizations/${organization.slug}`,
    metadata: { organizationId: organization.id, organizationName: organization.name },
  });
}

// ── Read / Feed queries ────────────────────────────────────────────────────

/**
 * Paginated notification feed for a user.
 */
async function getNotifications(userId, { page = 1, limit = 20, unreadOnly = false } = {}) {
  const parsedLimit = Math.min(parseInt(limit) || 20, 50);
  const parsedPage = parseInt(page) || 1;

  const where = { userId };
  if (unreadOnly) where.isRead = false;

  const { rows, count } = await Notification.findAndCountAll({
    where,
    include: [{
      model: User,
      as: 'actor',
      attributes: ['id', 'username', 'avatar'],
      required: false
    }],
    order: [['createdAt', 'DESC']],
    limit: parsedLimit,
    offset: (parsedPage - 1) * parsedLimit
  });

  return { notifications: rows, total: count, page: parsedPage, limit: parsedLimit };
}

/**
 * Returns the count of unread notifications for a user.
 */
async function getUnreadCount(userId) {
  return Notification.count({ where: { userId, isRead: false } });
}

/**
 * Mark specific notifications as read (ownership enforced via userId).
 */
async function markAsRead(notificationIds, userId) {
  return Notification.update(
    { isRead: true, readAt: new Date() },
    { where: { id: { [Op.in]: notificationIds }, userId } }
  );
}

/**
 * Mark all unread notifications for a user as read.
 */
async function markAllAsRead(userId) {
  return Notification.update(
    { isRead: true, readAt: new Date() },
    { where: { userId, isRead: false } }
  );
}

/**
 * Hard delete a notification (ownership enforced).
 */
async function deleteNotification(id, userId) {
  return Notification.destroy({ where: { id, userId } });
}

// ── Retention / cleanup ───────────────────────────────────────────────────

const RETENTION_DAYS = 90;

/**
 * Hard-deletes all Notification rows older than RETENTION_DAYS.
 * Called by the scheduled job — never exposed via HTTP.
 */
async function purgeOldNotifications() {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const deleted = await Notification.destroy({
    where: {
      createdAt: { [Op.lt]: cutoff }
    }
  });
  console.log(`[notificationService] purgeOldNotifications: deleted ${deleted} rows older than ${RETENTION_DAYS} days`);
  return deleted;
}

// ── Per-user preferences ──────────────────────────────────────────────────

const VALID_NOTIFICATION_TYPES = [
  'article_approved', 'article_commented', 'article_liked',
  'new_follower', 'endorsement_received', 'poll_result',
  'badge_earned', 'mention', 'report_resolved', 'system_announcement',
  'org_invite_received', 'org_join_approved', 'org_member_removed'
];

/**
 * Update a user's notification preferences.
 * @param {number} userId
 * @param {object} preferences - map of notification type → boolean
 * @returns {object} sanitized preferences that were saved
 */
async function updateNotificationPreferences(userId, preferences) {
  const sanitized = {};
  for (const [key, val] of Object.entries(preferences)) {
    if (VALID_NOTIFICATION_TYPES.includes(key) && typeof val === 'boolean') {
      sanitized[key] = val;
    }
  }
  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }
  user.notificationPreferences = sanitized;
  await user.save();
  return sanitized;
}

// ── Admin broadcast ───────────────────────────────────────────────────────

/**
 * Sends a system_announcement to all users (or all users of a specific role).
 * @param {object} payload - { title, body, actionUrl }
 * @param {string|null} targetRole - role to target, or null for all users
 * @returns {number} count of notifications created
 */
async function broadcastNotification(payload, targetRole = null, actor) {
  const where = broadcastAudienceWhere(targetRole);

  const users = await User.findAll({ where, attributes: ['id'] });
  const userIds = users.map(u => u.id);

  if (userIds.length === 0) return 0;

  const notifications = userIds.map(userId => ({
    userId,
    actorId: null,
    type: 'system_announcement',
    entityType: null,
    entityId: null,
    title: payload.title,
    body: payload.body || null,
    actionUrl: payload.actionUrl || null,
    isRead: false,
    metadata: payload.metadata || null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));

  await sequelize.transaction(async transaction => {
    await Notification.bulkCreate(notifications, { ignoreDuplicates: true, transaction });
    if (actor) await recordAdminActivity(actor, 'broadcast_sent', null, { targetRole, count: userIds.length }, transaction);
  });
  console.log(`[notificationService] broadcastNotification: sent to ${userIds.length} users`);

  // Fire-and-forget Web Push to each recipient so closed-app badges update.
  _fanOutPush(userIds, payload);

  return userIds.length;
}

function broadcastAudienceWhere(targetRole) {
  return { claimStatus: null, ...(targetRole ? { role: targetRole } : {}) };
}

async function countBroadcastRecipients(targetRole = null) {
  return User.count({ where: broadcastAudienceWhere(targetRole) });
}

module.exports = {
  countBroadcastRecipients,
  createNotification,
  notifyMany,
  notifyNewRegistration,
  notifyRegistrationArea,
  notifyArticleApproved,
  notifyNewComment,
  notifyNewFollower,
  notifyBadgeEarned,
  notifyEndorsement,
  notifyOrgInvite,
  notifyOrgJoinApproved,
  notifyOrgMemberRemoved,
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  purgeOldNotifications,
  updateNotificationPreferences,
  broadcastNotification
};
