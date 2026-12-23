'use strict';

const { Article, User, Organization, Location, LocationLink, TaggableItem, Tag, UserLocationRole, MediaAsset, sequelize } = require('../models');
const { resolvePriority, newsPlacement } = require('./newsPriority');
const { Op } = require('sequelize');
const { recordAdminActivity } = require('./adminActivityService');
const { ARTICLE_TYPES } = require('../constants/articleTypes');
const { isVideoProvider } = require('../../config/videoProviders');
const { parseFacebookVideoUrl, buildFacebookEmbedUrl, resolveFacebookVideo } = require('../../lib/utils/facebookVideo');
const { getDescendantLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const { syncTags, attachTags } = require('../utils/tagUtils');
const {
  normalizeRequiredText,
  normalizeOptionalText,
  normalizeBoolean,
  normalizeInteger,
  normalizeStringArray,
  normalizeEnum,
  escapeLikePattern,
  normalizeUrl,
  normalizePublicHttpUrl
} = require('../utils/validators');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_BANNER_IMAGE_URL = '/images/branding/news default.png';
const ARTICLE_STATUSES = ['draft', 'published', 'archived'];
const TITLE_MIN_LENGTH = 5;
const TITLE_MAX_LENGTH = 200;
const CONTENT_MIN_LENGTH = 10;
const CONTENT_MAX_LENGTH = 50000;
const SUMMARY_MAX_LENGTH = 500;
const MAX_DATABASE_ID = 2147483647;
const PUBLIC_PERSON = { claimStatus: { [Op.ne]: null }, slug: { [Op.ne]: null } };
const PUBLIC_ORGANIZATION = { isPublic: true };

function normalizeVideoSource(sourceUrl, sourceProvider, embedUrl, embedHtml) {
  const urlResult = normalizeUrl(sourceUrl, 'Source URL', true);
  if (urlResult.error) return urlResult;
  if (sourceProvider && !isVideoProvider(sourceProvider)) return { error: 'Invalid source provider.' };

  if (sourceProvider === 'facebook') {
    const source = parseFacebookVideoUrl(urlResult.value);
    if (!source) return { error: 'Paste a Facebook video or Reel link.' };
    const video = resolveFacebookVideo(source.url, embedUrl);
    return { sourceUrl: source.url, embedUrl: buildFacebookEmbedUrl(video), embedHtml: null };
  }

  return {
    sourceUrl: urlResult.value,
    embedUrl: typeof embedUrl === 'string' && embedUrl ? embedUrl.trim().slice(0, 2048) : null,
    embedHtml: typeof embedHtml === 'string' && embedHtml ? embedHtml.slice(0, 65535) : null,
  };
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

const shouldHideAuthor = (article, user) => {
  if (!article?.hideAuthor) return false;
  if (!user) return true;
  if (user.role === 'admin' || user.id === article.authorId) return false;
  return true;
};

const sanitizeArticle = (article, user) => {
  const data = article?.toJSON ? article.toJSON() : article;
  const enriched = {
    ...data,
    bannerImageAltText: data?.coverImage?.altText || null,
    bannerImageCaption: data?.coverImage?.caption || null,
    bannerImageCredit: data?.coverImage?.credit || null,
  };
  if (shouldHideAuthor(data, user)) {
    delete enriched.authorId;
    enriched.author = null;
  }
  return enriched;
};

const normalizeStatus = (status) => normalizeEnum(status, ARTICLE_STATUSES, 'Status');
const normalizeType = (type) => normalizeEnum(type, ARTICLE_TYPES, 'Article type');
const normalizeTags = (tags) => normalizeStringArray(tags, 'Tags');
const normalizeBannerImageUrl = (value) => normalizePublicHttpUrl(value, 'Banner image URL', true);

const PERSON_LINK_FIELDS = ['id', 'slug', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn', 'nickname', 'username'];
const ORGANIZATION_LINK_FIELDS = ['id', 'slug', 'name'];

const supportsProfileLinks = (type) => type === 'news' || type === 'video';

async function validateProfileLinks({ personIds, organizationIds }, type, transaction) {
  const values = {};
  const fields = [
    { key: 'personIds', input: personIds, model: User, where: PUBLIC_PERSON, label: 'people' },
    { key: 'organizationIds', input: organizationIds, model: Organization, where: PUBLIC_ORGANIZATION, label: 'organizations' },
  ];

  for (const { key, input, model, where, label } of fields) {
    if (input === undefined) continue;
    if (!Array.isArray(input)) return { error: `${key} must be an array.` };
    if (input.length && !supportsProfileLinks(type)) return { error: 'Profile links are available for news stories and videos.' };

    const ids = new Set();
    for (const id of input) {
      const normalized = normalizeInteger(id, key, 1, MAX_DATABASE_ID);
      if (normalized.error) return { error: normalized.error };
      ids.add(normalized.value);
    }

    if (ids.size) {
      const count = await model.count({ where: { ...where, id: [...ids] }, transaction });
      if (count !== ids.size) return { error: `Select public profiles for all linked ${label}.` };
    }
    values[key] = [...ids];
  }
  return { values };
}

async function setProfileLinks(article, { personIds, organizationIds }, transaction) {
  if (personIds !== undefined) await article.setLinkedPeople(personIds, { transaction });
  if (organizationIds !== undefined) await article.setLinkedOrganizations(organizationIds, { transaction });
}

async function attachProfileLinks(article, data, transaction) {
  if (!supportsProfileLinks(article.type)) return data;

  const [linkedPeople, linkedOrganizations] = await Promise.all([
    article.getLinkedPeople({
      where: PUBLIC_PERSON,
      attributes: PERSON_LINK_FIELDS,
      joinTableAttributes: [],
      order: [['id', 'ASC']],
      transaction,
    }),
    article.getLinkedOrganizations({
      where: PUBLIC_ORGANIZATION,
      attributes: article.type === 'video' ? [...ORGANIZATION_LINK_FIELDS, 'type'] : ORGANIZATION_LINK_FIELDS,
      joinTableAttributes: [],
      order: [['name', 'ASC'], ['id', 'ASC']],
      transaction,
    }),
  ]);
  return { ...data, linkedPeople, linkedOrganizations };
}

const normalizeCommentSettings = (data) => {
  const value = {};
  for (const field of ['commentsEnabled', 'commentsLocked']) {
    const result = normalizeBoolean(data[field], field);
    if (result.error) return result;
    if (result.value !== undefined) value[field] = result.value;
  }
  return { value };
};

const ARTICLE_MEDIA_INCLUDE = {
  model: MediaAsset,
  as: 'coverImage',
  attributes: ['id', 'url', 'variants', 'altText', 'caption', 'credit', 'uploadedByUserId'],
  required: false,
};

const normalizeOptionalPositiveInt = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return { error: 'Invalid cover image ID.' };
  return { value: parsed };
};

const resolveArticleCoverImage = async (coverImageId, userId, userRole, transaction) => {
  const normalized = normalizeOptionalPositiveInt(coverImageId);
  if (normalized && normalized.error) return { error: normalized.error };
  if (!normalized || normalized.value === null) return { value: null };

  const coverImage = await MediaAsset.findByPk(normalized.value, { transaction });
  if (!coverImage || coverImage.deletedAt || coverImage.status !== 'active') {
    return { error: 'Selected cover image was not found.' };
  }

  const canUseAny = ['admin', 'moderator'].includes(userRole);
  if (!canUseAny && coverImage.uploadedByUserId !== userId) {
    return { error: 'You do not have permission to use this cover image.' };
  }

  const preferredUrl = coverImage.variants?.articleCover?.url || coverImage.url;
  return { value: { asset: coverImage, bannerUrl: preferredUrl } };
};

const normalizeCoverMetaField = (value, fieldLabel, maxLength) => {
  if (value === undefined) return { value: undefined };
  if (value === null) return { value: null };
  if (typeof value !== 'string') return { error: `${fieldLabel} must be a string.` };
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  if (trimmed.length > maxLength) return { error: `${fieldLabel} must be ${maxLength} characters or fewer.` };
  return { value: trimmed };
};

const updateCoverMetadata = async (coverImage, metadata, transaction) => {
  if (!coverImage) return { success: true };
  const { bannerImageAltText, bannerImageCaption, bannerImageCredit } = metadata;
  let didChange = false;

  const altResult = normalizeCoverMetaField(bannerImageAltText, 'Cover image alt text', 255);
  if (altResult.error) return { success: false, error: altResult.error };
  if (altResult.value !== undefined) {
    coverImage.altText = altResult.value;
    didChange = true;
  }

  const captionResult = normalizeCoverMetaField(bannerImageCaption, 'Cover image caption', 500);
  if (captionResult.error) return { success: false, error: captionResult.error };
  if (captionResult.value !== undefined) {
    coverImage.caption = captionResult.value;
    didChange = true;
  }

  const creditResult = normalizeCoverMetaField(bannerImageCredit, 'Cover image credit', 255);
  if (creditResult.error) return { success: false, error: creditResult.error };
  if (creditResult.value !== undefined) {
    coverImage.credit = creditResult.value;
    didChange = true;
  }

  if (didChange) {
    await coverImage.save({ transaction });
  }

  return { success: true };
};


/**
 * Check if a moderator can manage (update/delete) a given article.
 * Uses UserLocationRole join table to determine moderator scope.
 */
const canModeratorManageArticle = async (articleId, moderatorUserId, transaction) => {
  if (!moderatorUserId) return false;

  const assignments = await UserLocationRole.findAll({
    where: { userId: moderatorUserId, roleKey: 'moderator' },
    attributes: ['locationId'],
    transaction,
  });

  if (assignments.length === 0) return false;

  const manageableIds = await getManageableLocationIdsFromAssignments(assignments, transaction);
  if (manageableIds.length === 0) return false;

  const link = await LocationLink.findOne({
    where: {
      entity_type: 'article',
      entity_id: articleId,
      location_id: { [Op.in]: manageableIds }
    },
    transaction,
  });
  return !!link;
};

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

function articlePin(type, { mapLat, mapLng }) {
  if (type !== 'news' && type !== 'video') return { mapLat: null, mapLng: null };
  if (mapLat === undefined && mapLng === undefined) return {};
  if (mapLat === null && mapLng === null) return { mapLat, mapLng };
  if (!Number.isFinite(mapLat) || Math.abs(mapLat) > 90 || !Number.isFinite(mapLng) || Math.abs(mapLng) > 180) {
    return null;
  }
  return { mapLat, mapLng };
}

/**
 * Create a new article.
 * @param {number} userId - ID of the authenticated creator
 * @param {string} userRole - role of the authenticated user
 * @param {object} articleData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object}>}
 */
const createArticle = async (userId, userRole, articleData) => {
  try {
    const { title, content, summary, category, status, type, tags, bannerImageUrl, coverImageId, bannerImageAltText, bannerImageCaption, bannerImageCredit, hideAuthor, newsApproved,
      sourceUrl, sourceProvider, sourceMeta, embedUrl, embedHtml, locationId } = articleData;

    if (sourceMeta?.videoKind !== undefined && !['educational', 'news'].includes(sourceMeta.videoKind)) {
      return { success: false, status: 400, message: 'Invalid video kind.' };
    }

    // Validate sourceUrl if provided
    let resolvedSourceUrl = null;
    let resolvedSourceProvider = null;
    let resolvedSourceMeta = null;
    let resolvedEmbedUrl = null;
    let resolvedEmbedHtml = null;

    if (sourceUrl !== undefined && sourceUrl !== null && sourceUrl !== '') {
      const source = normalizeVideoSource(sourceUrl, sourceProvider, embedUrl, embedHtml);
      if (source.error) {
        return { success: false, status: 400, message: source.error };
      }
      resolvedSourceUrl = source.sourceUrl;
      resolvedSourceProvider = sourceProvider || null;
      resolvedSourceMeta = (sourceMeta && typeof sourceMeta === 'object') ? sourceMeta : null;
      resolvedEmbedUrl = source.embedUrl;
      resolvedEmbedHtml = source.embedHtml;
    }

    const autoTitle = resolvedSourceMeta?.title || null;
    const rawTitle = (title === undefined || title === null || String(title).trim() === '') ? autoTitle : title;

    const titleResult = normalizeRequiredText(rawTitle, 'Title', TITLE_MIN_LENGTH, TITLE_MAX_LENGTH);
    if (titleResult.error) {
      return { success: false, status: 400, message: titleResult.error };
    }

    // Content is optional when a source URL is provided (existing behaviour for all
    // types, including the new 'video' type where the video link is the main content).
    const skipContentMin = !!resolvedSourceUrl;
    const rawContent = (content === undefined || content === null || String(content).trim() === '')
      ? (skipContentMin ? '' : content)
      : content;

    const contentResult = skipContentMin
      ? normalizeOptionalText(rawContent, 'Content', null, CONTENT_MAX_LENGTH)
      : normalizeRequiredText(rawContent, 'Content', CONTENT_MIN_LENGTH, CONTENT_MAX_LENGTH);
    if (contentResult.error) {
      return { success: false, status: 400, message: contentResult.error };
    }

    const summaryResult = normalizeOptionalText(summary, 'Summary', null, SUMMARY_MAX_LENGTH);
    if (summaryResult.error) {
      return { success: false, status: 400, message: summaryResult.error };
    }

    const categoryResult = normalizeOptionalText(category, 'Category', null, 100);
    if (categoryResult.error) {
      return { success: false, status: 400, message: categoryResult.error };
    }

    const statusResult = normalizeStatus(status);
    if (statusResult.error) {
      return { success: false, status: 400, message: statusResult.error };
    }

    const typeResult = normalizeType(type);
    if (typeResult.error) {
      return { success: false, status: 400, message: typeResult.error };
    }

    const tagsResult = normalizeTags(tags);
    if (tagsResult.error) {
      return { success: false, status: 400, message: tagsResult.error };
    }

    const bannerImageResult = normalizeBannerImageUrl(bannerImageUrl);
    if (bannerImageResult.error) {
      return { success: false, status: 400, message: bannerImageResult.error };
    }

    const hideAuthorResult = normalizeBoolean(hideAuthor, 'hideAuthor');
    if (hideAuthorResult.error) {
      return { success: false, status: 400, message: hideAuthorResult.error };
    }

    const commentSettings = normalizeCommentSettings(articleData);
    if (commentSettings.error) {
      return { success: false, status: 400, message: commentSettings.error };
    }

    const linkedLocation = locationId == null ? {} : normalizeInteger(locationId, 'Location ID', 1, 2147483647);
    if (linkedLocation.error) {
      return { success: false, status: 400, message: linkedLocation.error };
    }

    const articleType = typeResult.value || 'personal';
    const pin = articlePin(articleType, articleData);
    if (!pin) return { success: false, status: 400, message: 'Invalid map coordinates.' };
    const scenePhotos = normalizeBoolean(articleData.hasScenePhotos, 'hasScenePhotos');
    if (scenePhotos.error) return { success: false, status: 400, message: scenePhotos.error };

    const coverImageResult = await resolveArticleCoverImage(coverImageId, userId, userRole);
    if (coverImageResult.error) {
      return { success: false, status: 400, message: coverImageResult.error };
    }
    const coverImage = coverImageResult.value?.asset;

    const canApprove = ['admin', 'moderator'].includes(userRole);
    const newsApprovedResult = normalizeBoolean(newsApproved, 'newsApproved');
    const isPreApproved = canApprove && newsApprovedResult.value === true;
    const requestedStatus = statusResult.value || 'draft';
    const resolvedStatus = articleType === 'news' && !isPreApproved ? 'draft' : requestedStatus;
    const priority = resolvePriority(articleData, userRole, articleType === 'news' && isPreApproved && resolvedStatus === 'published');
    if (priority.status) return { success: false, ...priority };

    return await sequelize.transaction(async (transaction) => {
      const links = await validateProfileLinks(articleData, articleType, transaction);
      if (links.error) return { success: false, status: 400, message: links.error };

      if (linkedLocation.value && !await Location.findByPk(linkedLocation.value, { transaction })) {
        return { success: false, status: 400, message: 'Selected location was not found.' };
      }

      const coverMetaUpdate = await updateCoverMetadata(coverImage, { bannerImageAltText, bannerImageCaption, bannerImageCredit }, transaction);
      if (!coverMetaUpdate.success) {
        return { success: false, status: 400, message: coverMetaUpdate.error };
      }

      const article = await Article.create({
        title: titleResult.value,
        // Linked videos may omit the description, but Articles.content is NOT NULL.
        content: contentResult.value ?? '',
        summary: summaryResult.value,
        category: categoryResult.value,
        status: resolvedStatus,
        authorId: userId,
        publishedAt: resolvedStatus === 'published' ? new Date() : null,
        type: articleType,
        ...pin,
        bannerImageUrl: coverImageResult.value?.bannerUrl || (bannerImageResult.value ?? DEFAULT_BANNER_IMAGE_URL),
        coverImageId: coverImage?.id ?? null,
        hasScenePhotos: articleType === 'news' && scenePhotos.value === true,
        hideAuthor: hideAuthorResult.value ?? false,
        ...commentSettings.value,
        ...priority.fields,
        newsApprovedAt: isPreApproved ? new Date() : null,
        newsApprovedBy: isPreApproved ? userId : null,
        sourceUrl: resolvedSourceUrl,
        sourceProvider: resolvedSourceProvider,
        sourceMeta: resolvedSourceMeta,
        embedUrl: resolvedEmbedUrl,
        embedHtml: resolvedEmbedHtml
      }, { transaction });

      if (linkedLocation.value) {
        await LocationLink.create({
          location_id: linkedLocation.value,
          entity_type: 'article',
          entity_id: article.id
        }, { transaction });
      }
      await syncTags('article', article.id, tagsResult.value ?? [], transaction);
      if (supportsProfileLinks(articleType)) await setProfileLinks(article, links.values, transaction);

      const articleWithAuthor = await Article.findByPk(article.id, {
        transaction,
        include: [{
          model: User,
          as: 'author',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        }, ARTICLE_MEDIA_INCLUDE]
      });

      const articleWithTags = await attachTags('article', articleWithAuthor.toJSON(), transaction);
      const articleWithLinks = await attachProfileLinks(article, articleWithTags, transaction);
      return { success: true, data: { article: articleWithLinks } };
    });
  } catch (error) {
    console.error('Create article error:', error);
    return { success: false, status: 500, message: 'Error creating article.' };
  }
};

async function findTaggedArticleIds(pattern, operator) {
  const links = await TaggableItem.findAll({
    where: { entityType: 'article' },
    attributes: ['entityId'],
    include: [{
      model: Tag,
      as: 'tag',
      attributes: [],
      where: { name: { [operator]: pattern } },
    }],
    raw: true,
  });
  return [...new Set(links.map(link => link.entityId))];
}

/**
 * Get all articles with filtering and pagination.
 * @param {object} queryParams - from req.query
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object}>}
 */
const getAllArticles = async (queryParams, user, placementMode = 'feed') => {
  try {
    const { status, category, page = 1, limit = 10, authorId, type, tag, orderBy, order, isNews, newsApproved, search, locationId, videoKind, personId, organizationId } = queryParams;

    const parsedPage = Number(page);
    const parsedLimit = Number(limit);

    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      return { success: false, status: 400, message: 'Invalid page parameter.' };
    }

    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      return { success: false, status: 400, message: 'Invalid limit parameter. Must be between 1 and 100.' };
    }

    const where = {};

    if (status) {
      where.status = status;
    } else if (!user) {
      where.status = 'published';
    }

    if (category) {
      where.category = category;
    }

    if (type) {
      where.type = type;
      if (type === 'news') {
        where.newsApprovedAt = { [Op.ne]: null };
      }
    }

    const normalizedIsNews = typeof isNews === 'string' ? isNews.toLowerCase() : isNews;
    if (!type && (normalizedIsNews === true || normalizedIsNews === 'true' || normalizedIsNews === '1')) {
      where.type = 'news';
    }

    const normalizedNewsApproved = typeof newsApproved === 'string' ? newsApproved.toLowerCase() : newsApproved;
    if (normalizedNewsApproved === true || normalizedNewsApproved === 'true' || normalizedNewsApproved === '1') {
      where.newsApprovedAt = { [Op.ne]: null };
    }

    if (authorId !== undefined) {
      const parsedAuthorId = Number(authorId);
      if (!user) {
        return { success: false, status: 401, message: 'Authentication required.' };
      }
      if (!Number.isInteger(parsedAuthorId) || parsedAuthorId < 1) {
        return { success: false, status: 400, message: 'Invalid author ID.' };
      }
      if (user.role !== 'admin' && user.id !== parsedAuthorId) {
        where.status = 'published';
        where.hideAuthor = false;
      }
      where.authorId = parsedAuthorId;
    }

    // Match canViewArticle even when an explicit status filter is supplied.
    where[Op.and] = [{
      [Op.or]: [
        { status: 'published' },
        ...(user ? [{ authorId: user.id }] : []),
        ...(user?.role === 'admin' ? [{ type: { [Op.ne]: 'personal' } }] : []),
      ],
    }];

    const canReviewNews = user && ['admin', 'moderator'].includes(user.role);
    if (!canReviewNews) {
      where[Op.and] = (where[Op.and] || []).concat([{
        [Op.or]: [
          { type: { [Op.ne]: 'news' } },
          { newsApprovedAt: { [Op.ne]: null } },
          ...(user ? [{ authorId: user.id }] : [])
        ]
      }]);
    }

    if (videoKind) {
      if (!['educational', 'news'].includes(videoKind)) {
        return { success: false, status: 400, message: 'Invalid video kind.' };
      }
      where.type = 'video';
      where['sourceMeta.videoKind'] = videoKind;
    }

    const offset = (parsedPage - 1) * parsedLimit;

    const operator = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
    const searchTerm = String(search || '').trim();
    const tagsOnly = searchTerm.startsWith('#');
    const term = tagsOnly ? searchTerm.slice(1).trim() : searchTerm;
    if (term) {
      const textPattern = `%${operator === Op.iLike ? escapeLikePattern(term) : term}%`;
      const tagTerm = term.toLowerCase();
      const tagPattern = `%${operator === Op.iLike ? escapeLikePattern(tagTerm) : tagTerm}%`;
      const ids = await findTaggedArticleIds(tagPattern, operator);

      if (tagsOnly) {
        where[Op.and] = (where[Op.and] || []).concat({ id: { [Op.in]: ids } });
      } else {
        where[Op.or] = [
          { title: { [operator]: textPattern } },
          { summary: { [operator]: textPattern } },
          { content: { [operator]: textPattern } },
          { id: { [Op.in]: ids } },
        ];
      }
    }

    let sortField = 'updatedAt';
    if (orderBy === 'title') sortField = 'title';
    else if (orderBy === 'createdAt') sortField = 'createdAt';
    else if (orderBy === 'publishedAt') sortField = 'publishedAt';
    else if (orderBy === 'updatedAt') sortField = 'updatedAt';
    else if (orderBy === 'newsApprovedAt') sortField = 'newsApprovedAt';
    let sortDirection = 'DESC';
    if (order && String(order).toLowerCase() === 'asc') sortDirection = 'ASC';

    // Filter by location (and its descendants) via LocationLink
    if (locationId) {
      const parsedLocationId = parseInt(locationId, 10);
      if (!isNaN(parsedLocationId)) {
        const locationIds = await getDescendantLocationIds(parsedLocationId, true);
        const linkedArticleIds = await LocationLink.findAll({
          where: { location_id: { [Op.in]: locationIds }, entity_type: 'article' },
          attributes: ['entity_id'],
          raw: true
        });
        // Use -1 sentinel when no matches to ensure an empty result set without SQL errors
        where.id = { [Op.in]: linkedArticleIds.length > 0 ? linkedArticleIds.map(l => l.entity_id) : [-1] };
      }
    }

    const normalizedTag = String(tag || '').trim().toLowerCase();
    if (normalizedTag) {
      const linkedIds = await findTaggedArticleIds(`%${normalizedTag}%`, operator);
      where[Op.and] = (where[Op.and] || []).concat({ id: { [Op.in]: linkedIds } });
    }

    const profileFilters = [];
    for (const [value, field, association, publicWhere, fields] of [
      [personId, 'Person ID', 'linkedPeople', PUBLIC_PERSON, PERSON_LINK_FIELDS],
      [organizationId, 'Organization ID', 'linkedOrganizations', PUBLIC_ORGANIZATION, ORGANIZATION_LINK_FIELDS],
    ]) {
      if (value === undefined) continue;
      const id = normalizeInteger(value, field, 1, MAX_DATABASE_ID);
      if (id.error) return { success: false, status: 400, message: id.error };
      profileFilters.push({
        association,
        // Supply public display names for the active filters on shared video URLs.
        attributes: where.type === 'video' ? fields : [],
        through: { attributes: [] },
        required: true,
        where: { ...publicWhere, id: id.value },
      });
    }
    if (profileFilters.length) {
      // Existing profile feeds default to approved news. Videos use publication status alone.
      where[Op.and].push(where.type === 'video'
        ? { type: 'video', status: 'published' }
        : { type: 'news', status: 'published', newsApprovedAt: { [Op.ne]: null } });
    }

    const sorting = [[sortField, sortDirection], ['id', sortDirection]];
    const promote = where.type === 'news' && where.status === 'published' && where.newsApprovedAt &&
      sortField === 'newsApprovedAt' && sortDirection === 'DESC' && !profileFilters.length;
    const { placements, rank } = promote ? await newsPlacement(where, placementMode) : {};
    if (rank) sorting.unshift([rank, 'ASC']);

    const { count, rows: articles } = await Article.findAndCountAll({
      where,
      distinct: true,
      include: [{
        model: User,
        as: 'author',
        attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
      }, ARTICLE_MEDIA_INCLUDE, ...profileFilters],
      order: sorting,
      limit: parsedLimit,
      offset: parseInt(offset)
    });

    const sanitizedArticles = articles.map(article => {
      const item = sanitizeArticle(article, user);
      if (placements?.has(item.id)) item.newsPlacement = placements.get(item.id);
      return item;
    });
    const articlesWithTags = await attachTags('article', sanitizedArticles);

    return {
      success: true,
      data: {
        articles: articlesWithTags,
        pagination: {
          total: count,
          page: parsedPage,
          limit: parsedLimit,
          totalPages: Math.ceil(count / parsedLimit)
        }
      }
    };
  } catch (error) {
    console.error('Get articles error:', error);
    return { success: false, status: 500, message: 'Error fetching articles.' };
  }
};

const canViewArticle = (article, user) => {
  const isCreator = user?.id === article.authorId;
  if (article.type === 'news' && !article.newsApprovedAt) {
    const canReviewNews = user && ['admin', 'moderator'].includes(user.role);
    if (!isCreator && !canReviewNews) return false;
  }
  return article.status === 'published' || isCreator
    || (article.type !== 'personal' && user?.role === 'admin');
};

/**
 * Get a single article by ID.
 * @param {string|number} articleId - article primary key
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object}>}
 */
const getArticleById = async (articleId, user) => {
  try {
    const article = await Article.findByPk(articleId, {
      include: [{
        model: User,
        as: 'author',
        attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
      }, ARTICLE_MEDIA_INCLUDE]
    });

    if (!article) {
      return { success: false, status: 404, message: 'Article not found.' };
    }

    if (!canViewArticle(article, user)) {
      return { success: false, status: 403, message: 'Access denied.' };
    }

    const responseArticle = sanitizeArticle(article, user);
    const responseArticleWithTags = await attachTags('article', responseArticle);
    const responseArticleWithLinks = await attachProfileLinks(article, responseArticleWithTags);
    return { success: true, data: { article: responseArticleWithLinks } };
  } catch (error) {
    console.error('Get article error:', error);
    return { success: false, status: 500, message: 'Error fetching article.' };
  }
};

/**
 * Update an article.
 * @param {string|number} articleId - article primary key
 * @param {object} user - plain user object { id, role }
 * @param {object} updateData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object}>}
 */
const updateArticle = (articleId, user, updateData) => (
  sequelize.transaction(async (transaction) => {
    const { title, content, summary, category, status, type, tags, bannerImageUrl, coverImageId, bannerImageAltText, bannerImageCaption, bannerImageCredit, hideAuthor, newsApproved,
      sourceUrl, sourceProvider, sourceMeta, embedUrl, embedHtml } = updateData;

    if (sourceMeta?.videoKind !== undefined && !['educational', 'news'].includes(sourceMeta.videoKind)) {
      return { success: false, status: 400, message: 'Invalid video kind.' };
    }

    const article = await Article.findByPk(articleId, { transaction, lock: transaction.LOCK.UPDATE });

    if (!article) {
      return { success: false, status: 404, message: 'Article not found.' };
    }

    const isModerator = user.role === 'moderator';
    let moderatorAllowed = false;
    if (isModerator) {
      moderatorAllowed = await canModeratorManageArticle(articleId, user.id, transaction);
    }
    if (article.authorId !== user.id && !['admin', 'editor'].includes(user.role) && !moderatorAllowed) {
      return { success: false, status: 403, message: 'You do not have permission to update this article.' };
    }

    const typeResult = normalizeType(type);
    if (typeResult.error) {
      return { success: false, status: 400, message: typeResult.error };
    }

    const effectiveType = typeResult.value || article.type;
    const pin = articlePin(effectiveType, updateData);
    if (!pin) return { success: false, status: 400, message: 'Invalid map coordinates.' };
    article.set(pin);
    const scenePhotos = normalizeBoolean(updateData.hasScenePhotos, 'hasScenePhotos');
    if (scenePhotos.error) return { success: false, status: 400, message: scenePhotos.error };
    if (effectiveType !== 'news') article.hasScenePhotos = false;
    else if (scenePhotos.value !== undefined) article.hasScenePhotos = scenePhotos.value;

    const removingProfileLinks = supportsProfileLinks(article.type) && !supportsProfileLinks(effectiveType);
    const links = await validateProfileLinks(updateData, effectiveType, transaction);
    if (links.error) return { success: false, status: 400, message: links.error };

    const commentSettings = normalizeCommentSettings(updateData);
    if (commentSettings.error) {
      return { success: false, status: 400, message: commentSettings.error };
    }
    article.set(commentSettings.value);

    const titleResult = normalizeOptionalText(title, 'Title', TITLE_MIN_LENGTH, TITLE_MAX_LENGTH);
    if (titleResult.error) {
      return { success: false, status: 400, message: titleResult.error };
    }
    if (titleResult.value !== undefined && titleResult.value !== null) {
      article.title = titleResult.value;
    }

    const effectiveSourceUrl = sourceUrl !== undefined ? sourceUrl : article.sourceUrl;
    const isVideoWithSource = effectiveType === 'video' && effectiveSourceUrl;
    const contentMinLength = isVideoWithSource ? null : CONTENT_MIN_LENGTH;
    const contentResult = normalizeOptionalText(content, 'Content', contentMinLength, CONTENT_MAX_LENGTH);
    if (contentResult.error) {
      return { success: false, status: 400, message: contentResult.error };
    }
    if (contentResult.value !== undefined && contentResult.value !== null) {
      article.content = contentResult.value;
    }

    const summaryResult = normalizeOptionalText(summary, 'Summary', null, SUMMARY_MAX_LENGTH);
    if (summaryResult.error) {
      return { success: false, status: 400, message: summaryResult.error };
    }
    if (summaryResult.value !== undefined) {
      article.summary = summaryResult.value;
    }

    const categoryResult = normalizeOptionalText(category, 'Category', null, 100);
    if (categoryResult.error) {
      return { success: false, status: 400, message: categoryResult.error };
    }
    if (categoryResult.value !== undefined) {
      article.category = categoryResult.value;
    }

    const statusResult = normalizeStatus(status);
    if (statusResult.error) {
      return { success: false, status: 400, message: statusResult.error };
    }
    if (statusResult.value) {
      article.status = statusResult.value;
      if (statusResult.value === 'published' && !article.publishedAt) {
        article.publishedAt = new Date();
      }
    }

    const tagsResult = normalizeTags(tags);
    if (tagsResult.error) {
      return { success: false, status: 400, message: tagsResult.error };
    }

    if (bannerImageUrl !== undefined) {
      const bannerImageResult = normalizeBannerImageUrl(bannerImageUrl);
      if (bannerImageResult.error) {
        return { success: false, status: 400, message: bannerImageResult.error };
      }
      article.bannerImageUrl = bannerImageResult.value ?? DEFAULT_BANNER_IMAGE_URL;
    }

    let coverImageForMetadata;
    if (coverImageId !== undefined) {
      const coverImageResult = await resolveArticleCoverImage(coverImageId, user.id, user.role, transaction);
      if (coverImageResult.error) {
        return { success: false, status: 400, message: coverImageResult.error };
      }
      if (coverImageResult.value?.asset) {
        coverImageForMetadata = coverImageResult.value.asset;
        article.coverImageId = coverImageForMetadata.id;
        article.bannerImageUrl = coverImageResult.value.bannerUrl || article.bannerImageUrl;
      } else {
        article.coverImageId = null;
      }
    } else if (article.coverImageId && (bannerImageAltText !== undefined || bannerImageCaption !== undefined || bannerImageCredit !== undefined)) {
      coverImageForMetadata = await MediaAsset.findByPk(article.coverImageId, { transaction });
    }

    if (hideAuthor !== undefined) {
      const hideAuthorResult = normalizeBoolean(hideAuthor, 'hideAuthor');
      if (hideAuthorResult.error) {
        return { success: false, status: 400, message: hideAuthorResult.error };
      }
      article.hideAuthor = hideAuthorResult.value;
    }

    if (typeResult.value) {
      article.type = typeResult.value;
      if (typeResult.value !== 'news') {
        article.newsApprovedAt = null;
        article.newsApprovedBy = null;
      }
    }

    if (['admin', 'moderator'].includes(user.role) && newsApproved !== undefined) {
      const newsApprovedResult = normalizeBoolean(newsApproved, 'newsApproved');
      if (newsApprovedResult.error) {
        return { success: false, status: 400, message: newsApprovedResult.error };
      }
      if (newsApprovedResult.value === true) {
        article.newsApprovedAt = article.newsApprovedAt ?? new Date();
        article.newsApprovedBy = article.newsApprovedBy ?? user.id;
      } else if (newsApprovedResult.value === false) {
        article.newsApprovedAt = null;
        article.newsApprovedBy = null;
      }
    }

    if (sourceUrl !== undefined) {
      if (sourceUrl === null || sourceUrl === '') {
        article.sourceUrl = null;
        article.sourceProvider = null;
        article.sourceMeta = null;
        article.embedUrl = null;
        article.embedHtml = null;
      } else {
        const source = normalizeVideoSource(sourceUrl, sourceProvider, embedUrl, embedHtml);
        if (source.error) {
          return { success: false, status: 400, message: source.error };
        }
        article.sourceUrl = source.sourceUrl;
        article.sourceProvider = sourceProvider || null;
        article.sourceMeta = (sourceMeta && typeof sourceMeta === 'object') ? sourceMeta : null;
        article.embedUrl = source.embedUrl;
        article.embedHtml = source.embedHtml;

        if (title === undefined && article.sourceMeta?.title && !article.title) {
          article.title = String(article.sourceMeta.title).slice(0, TITLE_MAX_LENGTH);
        }
      }
    }

    if (article.type === 'news' && !article.newsApprovedAt && article.status === 'published') {
      article.status = 'draft';
      article.publishedAt = null;
    }

    const priority = resolvePriority(updateData, user.role,
      article.type === 'news' && article.status === 'published' && article.newsApprovedAt);
    if (priority.status) return { success: false, ...priority };
    article.set(priority.fields);

    const coverMetaUpdate = await updateCoverMetadata(
      coverImageForMetadata, { bannerImageAltText, bannerImageCaption, bannerImageCredit }, transaction
    );
    if (!coverMetaUpdate.success) {
      return { success: false, status: 400, message: coverMetaUpdate.error };
    }

    await article.save({ transaction });

    // Sync tags if tags were provided in the update
    if (tagsResult.value !== undefined) {
      await syncTags('article', article.id, tagsResult.value, transaction);
    }
    if (removingProfileLinks) {
      await setProfileLinks(article, { personIds: [], organizationIds: [] }, transaction);
    } else if (supportsProfileLinks(effectiveType)) {
      await setProfileLinks(article, links.values, transaction);
    }

    const updatedArticle = await Article.findByPk(articleId, {
      transaction,
      include: [{
        model: User,
        as: 'author',
        attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
      }, ARTICLE_MEDIA_INCLUDE]
    });

    const updatedArticleData = await attachTags('article', updatedArticle.toJSON(), transaction);
    const updatedArticleWithLinks = await attachProfileLinks(article, updatedArticleData, transaction);
    return { success: true, data: { article: updatedArticleWithLinks } };
  }).catch((error) => {
    console.error('Update article error:', error);
    return { success: false, status: 500, message: 'Error updating article.' };
  })
);

/**
 * Delete an article.
 * @param {string|number} articleId - article primary key
 * @param {object} user - plain user object { id, role }
 * @returns {Promise<{success: boolean, status?: number, message?: string}>}
 */
const deleteArticle = async (articleId, user) => {
  try {
    const article = await Article.findByPk(articleId);

    if (!article) {
      return { success: false, status: 404, message: 'Article not found.' };
    }

    const isModerator = user.role === 'moderator';
    let moderatorAllowed = false;
    if (isModerator) {
      moderatorAllowed = await canModeratorManageArticle(articleId, user.id);
    }
    if (article.authorId !== user.id && user.role !== 'admin' && !moderatorAllowed) {
      return { success: false, status: 403, message: 'You do not have permission to delete this article.' };
    }

    if (['admin', 'moderator'].includes(user.role)) {
      await sequelize.transaction(async transaction => {
        const target = await Article.findByPk(article.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!target) return;
        await target.destroy({ transaction });
        await recordAdminActivity(user, 'article_removed', article.id, {}, transaction);
      });
    } else {
      await article.destroy();
    }
    return { success: true };
  } catch (error) {
    console.error('Delete article error:', error);
    return { success: false, status: 500, message: 'Error deleting article.' };
  }
};

/**
 * Approve an article as news.
 * @param {string|number} articleId - article primary key
 * @param {object} user - plain user object { id, role }
 * @returns {Promise<{success: boolean, status?: number, message?: string, data?: object}>}
 */
const approveNews = async (articleId, user) => {
  try {
    const article = await Article.findByPk(articleId);

    if (!article) {
      return { success: false, status: 404, message: 'Article not found.' };
    }

    if (article.type !== 'news') {
      return { success: false, status: 400, message: 'Article is not flagged as news.' };
    }

    article.newsApprovedAt = new Date();
    article.newsApprovedBy = user.id;
    article.status = 'published';
    if (!article.publishedAt) {
      article.publishedAt = new Date();
    }

    await article.save();

    const updatedArticle = await Article.findByPk(articleId, {
      include: [
        {
          model: User,
          as: 'author',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'isVerified']
        }
      ]
    });

    return { success: true, data: { article: updatedArticle } };
  } catch (error) {
    console.error('Approve news error:', error);
    return { success: false, status: 500, message: 'Error approving news.' };
  }
};

/**
 * Get article counts grouped by category.
 * @param {object} queryParams - { type, status }
 * @returns {Promise<{success: boolean, data?: object, status?: number, message?: string}>}
 */
const getCategoryCounts = async (queryParams = {}) => {
  try {
    const { type, status = 'published', videoKind } = queryParams;

    const where = { category: { [Op.ne]: null } };
    if (type) where.type = type;
    if (status) where.status = status;

    if (videoKind) {
      if (!['educational', 'news'].includes(videoKind)) {
        return { success: false, status: 400, message: 'Invalid video kind.' };
      }
      where.type = 'video';
      where['sourceMeta.videoKind'] = videoKind;
    }

    if (where.type === 'news') where.newsApprovedAt = { [Op.ne]: null };

    const rows = await Article.findAll({
      attributes: [
        'category',
        [sequelize.fn('COUNT', sequelize.col('id')), 'count']
      ],
      where,
      group: ['category'],
      raw: true
    });

    const counts = Object.fromEntries(rows
      .filter(({ category }) => category?.trim())
      .map(({ category, count }) => [category, parseInt(count, 10)]));

    return { success: true, data: { counts } };
  } catch (error) {
    console.error('Get category counts error:', error);
    return { success: false, status: 500, message: 'Error fetching category counts.' };
  }
};

module.exports = {
  sanitizeArticle,
  canViewArticle,
  createArticle,
  getAllArticles,
  getArticleById,
  updateArticle,
  deleteArticle,
  approveNews,
  getCategoryCounts
};
