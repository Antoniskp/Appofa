'use strict';
const { logFailure } = require('../utils/logFailure');

const { Op } = require('sequelize');
const { Tag, TaggableItem, Topic, TopicExternalLink, TopicFollow, sequelize } = require('../models');
const { slugifyTopic } = require('../utils/topicUtils');
const { escapeLikePattern, normalizePublicHttpUrl } = require('../utils/validators');
const { VIDEO_PROVIDER_NAMES, isVideoProvider } = require('../../config/videoProviders');
const { parseFacebookVideoUrl } = require('../../lib/utils/facebookVideo');

const ENTITY_TYPES = ['article', 'poll', 'suggestion'];
const TOPIC_STATUSES = ['active', 'hidden', 'merged'];
const LINK_STATUSES = ['approved', 'pending', 'rejected'];
const LINK_PROVIDERS = [...Object.keys(VIDEO_PROVIDER_NAMES), 'x', 'twitter', 'website'];
const LINK_SOURCE_TYPES = ['video', 'post', 'article', 'official', 'dataset', 'link'];

function normalizeAliases(value) {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  const aliases = [];
  const seen = new Set();
  for (const item of raw) {
    const alias = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    const key = alias.toLowerCase();
    if (alias && !seen.has(key)) {
      seen.add(key);
      aliases.push(alias);
    }
  }
  return aliases.slice(0, 20);
}

function detectProvider(url) {
  if (parseFacebookVideoUrl(url)) return 'facebook';
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'youtu.be' || host.endsWith('youtube.com')) return 'youtube';
    if (host.endsWith('tiktok.com')) return 'tiktok';
    if (host === 'x.com' || host.endsWith('.x.com')) return 'x';
    if (host === 'twitter.com' || host.endsWith('.twitter.com')) return 'twitter';
  } catch {
    return 'website';
  }
  return 'website';
}

function plain(instance) {
  return instance?.toJSON ? instance.toJSON() : instance;
}

async function getCountsForTagIds(tagIds) {
  const result = {};
  tagIds.forEach((id) => {
    result[id] = { article: 0, poll: 0, suggestion: 0 };
  });

  if (!tagIds.length) return result;

  const rows = await TaggableItem.findAll({
    where: { tagId: { [Op.in]: tagIds } },
    attributes: [
      'tagId',
      'entityType',
      [sequelize.fn('COUNT', sequelize.col('id')), 'count']
    ],
    group: ['tagId', 'entityType'],
    raw: true
  });

  rows.forEach((row) => {
    if (!result[row.tagId]) result[row.tagId] = { article: 0, poll: 0, suggestion: 0 };
    if (ENTITY_TYPES.includes(row.entityType)) {
      result[row.tagId][row.entityType] = parseInt(row.count, 10) || 0;
    }
  });

  return result;
}

function totalCounts(counts) {
  return (counts.article || 0) + (counts.poll || 0) + (counts.suggestion || 0);
}

async function getFollowStates(topicIds, userId) {
  const result = {};
  const ids = [...new Set(topicIds.filter(Boolean))];
  ids.forEach((id) => {
    result[id] = { followersCount: 0, isFollowing: false };
  });

  if (!ids.length) return result;

  const countRows = await TopicFollow.findAll({
    where: { topicId: { [Op.in]: ids } },
    attributes: [
      'topicId',
      [sequelize.fn('COUNT', sequelize.col('id')), 'count']
    ],
    group: ['topicId'],
    raw: true
  });

  countRows.forEach((row) => {
    if (!result[row.topicId]) result[row.topicId] = { followersCount: 0, isFollowing: false };
    result[row.topicId].followersCount = parseInt(row.count, 10) || 0;
  });

  if (userId) {
    const followedRows = await TopicFollow.findAll({
      where: { topicId: { [Op.in]: ids }, userId },
      attributes: ['topicId'],
      raw: true
    });
    followedRows.forEach((row) => {
      if (!result[row.topicId]) result[row.topicId] = { followersCount: 0, isFollowing: false };
      result[row.topicId].isFollowing = true;
    });
  }

  return result;
}

function topicDto(topic, counts = {}, links = [], followState = {}) {
  const data = plain(topic);
  const tag = data.tag || null;
  const resolvedCounts = counts || { article: 0, poll: 0, suggestion: 0 };
  const resolvedFollowState = followState || {};
  return {
    id: data.id,
    tagId: data.tagId,
    name: data.name,
    slug: data.slug,
    description: data.description || '',
    aliases: Array.isArray(data.aliases) ? data.aliases : [],
    heroImageUrl: data.heroImageUrl || '',
    status: data.status,
    isFeatured: Boolean(data.isFeatured),
    tagName: tag?.name || data.name,
    count: totalCounts(resolvedCounts),
    counts: resolvedCounts,
    followersCount: resolvedFollowState.followersCount || 0,
    isFollowing: Boolean(resolvedFollowState.isFollowing),
    externalLinks: links.map((link) => plain(link))
  };
}

function fallbackTopicDto(tag, counts = {}) {
  const data = plain(tag);
  const resolvedCounts = counts || { article: 0, poll: 0, suggestion: 0 };
  return {
    id: null,
    tagId: data.id,
    name: data.name,
    slug: slugifyTopic(data.name),
    description: '',
    aliases: [],
    heroImageUrl: '',
    status: 'active',
    isFeatured: false,
    tagName: data.name,
    count: totalCounts(resolvedCounts),
    counts: resolvedCounts,
    followersCount: 0,
    isFollowing: false,
    externalLinks: []
  };
}

function compareTopics(a, b, sort) {
  switch (sort) {
    case 'articles':
      return (b.counts.article || 0) - (a.counts.article || 0)
        || b.followersCount - a.followersCount
        || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug);
    case 'followers':
      return b.followersCount - a.followersCount
        || (b.counts.article || 0) - (a.counts.article || 0)
        || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug);
    default:
      return Number(b.isFeatured) - Number(a.isFeatured) || b.count - a.count || a.name.localeCompare(b.name);
  }
}

async function listTopics({ includeHidden = false, q = '', limit = 100, sort, userId = null } = {}) {
  const parsedLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
  const term = String(q || '').trim().toLowerCase();
  const isPostgres = sequelize.getDialect() === 'postgres';
  const searchOperator = isPostgres ? Op.iLike : Op.like;
  const namePattern = `%${isPostgres ? escapeLikePattern(term) : term}%`;

  const topicWhere = {};
  if (!includeHidden) topicWhere.status = 'active';
  if (term) {
    topicWhere[Op.or] = [{ name: { [searchOperator]: namePattern } }];
    const slugTerm = slugifyTopic(term);
    if (slugTerm) topicWhere[Op.or].push({ slug: { [searchOperator]: `%${slugTerm}%` } });
  }

  const topics = await Topic.findAll({
    where: topicWhere,
    include: [
      { model: Tag, as: 'tag', required: false, attributes: ['id', 'name'] },
      {
        model: TopicExternalLink,
        as: 'externalLinks',
        required: false,
        where: includeHidden ? undefined : { status: 'approved' },
        separate: true,
        order: [['order', 'ASC'], ['createdAt', 'DESC']]
      }
    ],
    order: [['isFeatured', 'DESC'], ['name', 'ASC']]
  });

  const topicTagIds = topics.map((topic) => topic.tagId).filter(Boolean);
  const followStates = await getFollowStates(topics.map((topic) => topic.id), userId);
  const countsByTagId = await getCountsForTagIds(topicTagIds);
  const curated = topics.map((topic) => topicDto(
    topic,
    topic.tagId ? countsByTagId[topic.tagId] : undefined,
    topic.externalLinks || [],
    followStates[topic.id]
  ));

  const usedTagIds = new Set(topicTagIds);
  const usedSlugs = new Set(curated.map((topic) => topic.slug));
  const tagWhere = {};
  if (term) {
    tagWhere.name = { [searchOperator]: namePattern };
  }

  const tags = await Tag.findAll({
    where: tagWhere,
    include: [{ model: TaggableItem, as: 'taggableItems', required: true, attributes: ['id'] }],
    order: [['name', 'ASC']]
  });
  const fallbackTagIds = tags.map((tag) => tag.id).filter((id) => !usedTagIds.has(id));
  const fallbackCountsByTagId = await getCountsForTagIds(fallbackTagIds);
  const fallback = tags
    .filter((tag) => !usedTagIds.has(tag.id) && !usedSlugs.has(slugifyTopic(tag.name)))
    .map((tag) => fallbackTopicDto(tag, fallbackCountsByTagId[tag.id]))
    .filter((topic) => topic.count > 0);

  return [...curated, ...fallback]
    .filter((topic) => includeHidden || topic.status === 'active')
    .sort((a, b) => compareTopics(a, b, sort))
    .slice(0, parsedLimit);
}

async function getTopicBySlug(slug, { includeHidden = false, userId = null } = {}) {
  const normalizedSlug = slugifyTopic(decodeURIComponent(String(slug || '')));
  if (!normalizedSlug) return null;

  const options = {
    include: [
      { model: Tag, as: 'tag', required: false, attributes: ['id', 'name'] },
      {
        model: TopicExternalLink,
        as: 'externalLinks',
        required: false,
        where: includeHidden ? undefined : { status: 'approved' },
        separate: true,
        order: [['order', 'ASC'], ['createdAt', 'DESC']]
      }
    ]
  };
  let topic = await Topic.findOne({ ...options, where: { slug: normalizedSlug } });
  let tag;
  if (!topic) {
    const tags = await Tag.findAll({ order: [['name', 'ASC']] });
    tag = tags.find((item) => slugifyTopic(item.name) === normalizedSlug);
    if (!tag) return null;
    topic = await Topic.findOne({ ...options, where: { tagId: tag.id } });
  }

  if (topic) {
    if (!includeHidden && topic.status !== 'active') return null;
    const countsByTagId = topic.tagId ? await getCountsForTagIds([topic.tagId]) : {};
    const followStates = await getFollowStates([topic.id], userId);
    return topicDto(
      topic,
      topic.tagId ? countsByTagId[topic.tagId] : undefined,
      topic.externalLinks || [],
      followStates[topic.id]
    );
  }

  const countsByTagId = await getCountsForTagIds([tag.id]);
  const fallback = fallbackTopicDto(tag, countsByTagId[tag.id]);
  return fallback.count > 0 ? fallback : null;
}

async function findOrCreateTagForTopic(name, transaction) {
  const tagName = String(name || '').trim().toLowerCase();
  if (!tagName) return null;
  const [tag] = await Tag.findOrCreate({ where: { name: tagName }, transaction });
  return tag;
}

async function ensureTopicForSlug(slug, userId = null) {
  const normalizedSlug = slugifyTopic(decodeURIComponent(String(slug || '')));
  if (!normalizedSlug) return null;

  const existingTopic = await Topic.findOne({ where: { slug: normalizedSlug } });
  if (existingTopic) return existingTopic;

  const tags = await Tag.findAll({ order: [['name', 'ASC']] });
  const tag = tags.find((item) => slugifyTopic(item.name) === normalizedSlug);
  if (!tag) return null;

  try {
    return await Topic.create({
      tagId: tag.id,
      name: tag.name,
      slug: normalizedSlug,
      status: 'active',
      isFeatured: false,
      createdByUserId: userId,
      updatedByUserId: userId
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      return Topic.findOne({ where: { [Op.or]: [{ slug: normalizedSlug }, { tagId: tag.id }] } });
    }
    throw error;
  }
}

function normalizeTopicPayload(payload) {
  const name = String(payload.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120) {
    return { error: 'Topic name must be between 2 and 120 characters.' };
  }

  const slug = slugifyTopic(payload.slug || name);
  if (!slug) return { error: 'Topic slug is required.' };

  const status = payload.status || 'active';
  if (!TOPIC_STATUSES.includes(status)) return { error: 'Invalid topic status.' };

  const heroImageResult = normalizePublicHttpUrl(payload.heroImageUrl, 'Hero image URL', true);
  if (heroImageResult.error) return { error: heroImageResult.error };

  return {
    value: {
      name,
      slug,
      description: payload.description ? String(payload.description).trim().slice(0, 2000) : null,
      aliases: normalizeAliases(payload.aliases),
      heroImageUrl: heroImageResult.value || null,
      status,
      isFeatured: Boolean(payload.isFeatured)
    }
  };
}

function normalizeExternalLink(raw, index, userId) {
  const urlResult = normalizePublicHttpUrl(raw.url, `External link ${index + 1} URL`, false);
  if (urlResult.error) return { error: urlResult.error };

  const provider = LINK_PROVIDERS.includes(raw.provider) ? raw.provider : detectProvider(urlResult.value);
  const status = LINK_STATUSES.includes(raw.status) ? raw.status : 'approved';
  const sourceType = LINK_SOURCE_TYPES.includes(raw.sourceType) ? raw.sourceType : (isVideoProvider(provider) ? 'video' : 'link');

  return {
    value: {
      url: urlResult.value,
      provider,
      sourceType,
      title: raw.title ? String(raw.title).trim().slice(0, 500) : null,
      description: raw.description ? String(raw.description).trim().slice(0, 1000) : null,
      thumbnailUrl: raw.thumbnailUrl ? String(raw.thumbnailUrl).trim().slice(0, 2048) : null,
      embedUrl: raw.embedUrl ? String(raw.embedUrl).trim().slice(0, 2048) : null,
      embedHtml: raw.embedHtml ? String(raw.embedHtml).trim().slice(0, 65535) : null,
      status,
      submittedByUserId: raw.submittedByUserId || userId || null,
      order: Number.isInteger(Number(raw.order)) ? Number(raw.order) : index
    }
  };
}

async function syncExternalLinks(topicId, links, userId, transaction) {
  if (!Array.isArray(links)) return;
  const normalized = [];
  for (let i = 0; i < links.length; i += 1) {
    const result = normalizeExternalLink(links[i], i, userId);
    if (result.error) {
      throw Object.assign(new Error(result.error), { status: 400 });
    }
    normalized.push(result.value);
  }

  await TopicExternalLink.destroy({ where: { topicId }, transaction });
  if (normalized.length) {
    await TopicExternalLink.bulkCreate(
      normalized.map((link) => ({ ...link, topicId })),
      { transaction }
    );
  }
}

async function createTopic(payload, userId) {
  const normalized = normalizeTopicPayload(payload);
  if (normalized.error) return { success: false, status: 400, message: normalized.error };

  const transaction = await sequelize.transaction();
  try {
    const tag = await findOrCreateTagForTopic(payload.tagName || normalized.value.name, transaction);
    const topic = await Topic.create({
      ...normalized.value,
      tagId: tag?.id || null,
      createdByUserId: userId,
      updatedByUserId: userId
    }, { transaction });

    await syncExternalLinks(topic.id, payload.externalLinks || [], userId, transaction);
    await transaction.commit();
    return { success: true, data: await getTopicBySlug(topic.slug, { includeHidden: true }) };
  } catch (error) {
    await transaction.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      return { success: false, status: 409, message: 'A topic with this slug or tag already exists.' };
    }
    logFailure('createTopic error:', error);
    return { success: false, status: error.status || 500, message: error.message || 'Failed to create topic.' };
  }
}

async function updateTopic(id, payload, userId) {
  const topic = await Topic.findByPk(id);
  if (!topic) return { success: false, status: 404, message: 'Topic not found.' };

  const normalized = normalizeTopicPayload({ ...topic.toJSON(), ...payload });
  if (normalized.error) return { success: false, status: 400, message: normalized.error };

  const transaction = await sequelize.transaction();
  try {
    let tagId = topic.tagId;
    if (payload.tagName !== undefined) {
      const tag = await findOrCreateTagForTopic(payload.tagName || normalized.value.name, transaction);
      tagId = tag?.id || null;
    }

    await topic.update({
      ...normalized.value,
      tagId,
      updatedByUserId: userId
    }, { transaction });

    if (payload.externalLinks !== undefined) {
      await syncExternalLinks(topic.id, payload.externalLinks, userId, transaction);
    }

    await transaction.commit();
    return { success: true, data: await getTopicBySlug(topic.slug, { includeHidden: true }) };
  } catch (error) {
    await transaction.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      return { success: false, status: 409, message: 'A topic with this slug or tag already exists.' };
    }
    logFailure('updateTopic error:', error);
    return { success: false, status: error.status || 500, message: error.message || 'Failed to update topic.' };
  }
}

async function followTopic(slug, userId) {
  if (!userId) return { success: false, status: 401, message: 'Authentication required.' };

  try {
    const topic = await ensureTopicForSlug(slug, userId);
    if (!topic || topic.status !== 'active') {
      return { success: false, status: 404, message: 'Topic not found.' };
    }

    await TopicFollow.findOrCreate({
      where: { topicId: topic.id, userId },
      defaults: { topicId: topic.id, userId }
    });

    return { success: true, data: await getTopicBySlug(topic.slug, { userId }) };
  } catch (error) {
    logFailure('followTopic error:', error);
    return { success: false, status: 500, message: 'Failed to follow topic.' };
  }
}

async function unfollowTopic(slug, userId) {
  if (!userId) return { success: false, status: 401, message: 'Authentication required.' };

  try {
    const normalizedSlug = slugifyTopic(decodeURIComponent(String(slug || '')));
    const topic = await Topic.findOne({ where: { slug: normalizedSlug } });
    if (!topic) {
      return { success: false, status: 404, message: 'Topic not found.' };
    }

    await TopicFollow.destroy({ where: { topicId: topic.id, userId } });
    return { success: true, data: await getTopicBySlug(topic.slug, { userId }) };
  } catch (error) {
    logFailure('unfollowTopic error:', error);
    return { success: false, status: 500, message: 'Failed to unfollow topic.' };
  }
}

async function listFollowedTopics(userId) {
  if (!userId) return [];

  const follows = await TopicFollow.findAll({
    where: { userId },
    include: [
      {
        model: Topic,
        as: 'topic',
        required: true,
        where: { status: 'active' },
        include: [
          { model: Tag, as: 'tag', required: false, attributes: ['id', 'name'] },
          {
            model: TopicExternalLink,
            as: 'externalLinks',
            required: false,
            where: { status: 'approved' },
            separate: true,
            order: [['order', 'ASC'], ['createdAt', 'DESC']]
          }
        ]
      }
    ],
    order: [['createdAt', 'DESC']]
  });

  const topics = follows.map((follow) => follow.topic).filter(Boolean);
  const tagIds = topics.map((topic) => topic.tagId).filter(Boolean);
  const countsByTagId = await getCountsForTagIds(tagIds);
  const followStates = await getFollowStates(topics.map((topic) => topic.id), userId);

  return topics.map((topic) => topicDto(
    topic,
    topic.tagId ? countsByTagId[topic.tagId] : undefined,
    topic.externalLinks || [],
    followStates[topic.id]
  ));
}

module.exports = {
  listTopics,
  getTopicBySlug,
  createTopic,
  updateTopic,
  followTopic,
  unfollowTopic,
  listFollowedTopics
};
