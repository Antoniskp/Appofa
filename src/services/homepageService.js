'use strict';

const { Op, QueryTypes, fn, col } = require('sequelize');
const articleService = require('../services/articleService');
const audience = require('./pollAudience');
const pollService = require('../services/pollService');
const locationService = require('../services/locationService');
const { attachTags } = require('../utils/tagUtils');
const { getAncestorLocationIds, getDescendantLocationIds } = require('../utils/locationUtils');
const { shouldHideSuggestionAuthor } = require('../utils/suggestionAuthorVisibility');
const {
  HomepageSettings,
  Manifest,
  Suggestion,
  SuggestionVote,
  User,
  Location,
  Organization,
  Tag,
  TaggableItem,
  sequelize,
} = require('../models');

const DEFAULT_MANIFEST_SECTION = { enabled: true, audience: 'all' };
const DEFAULT_FEATURED_POLL = { enabled: false, audience: 'all', pollId: null };
const HOMEPAGE_SUPPORTERS_LIMIT = 8;
const HOMEPAGE_TAG_LIMIT = 5;
const HOMEPAGE_POLL_CANDIDATES = 10;
const RECENT_WINDOW = 30 * 24 * 60 * 60 * 1000;

const { getGuestVoterId } = require('../utils/guestVoter');

async function getOrCreateSettings() {
  let settings = await HomepageSettings.findOne();
  if (!settings) {
    settings = await HomepageSettings.create({
      manifestSection: DEFAULT_MANIFEST_SECTION,
      featuredPoll: DEFAULT_FEATURED_POLL,
    });
  }
  return {
    manifestSection: settings.manifestSection,
    featuredPoll: settings.featuredPoll,
  };
}

async function getTopTags(entityType) {
  const count = fn('COUNT', col('taggableItems.id'));
  const rows = await Tag.findAll({
    attributes: ['name', [count, 'usageCount']],
    include: [{ model: TaggableItem, as: 'taggableItems', where: { entityType }, required: true, attributes: [] }],
    group: ['Tag.id', 'Tag.name'],
    order: [[count, 'DESC'], ['name', 'ASC']],
    limit: HOMEPAGE_TAG_LIMIT,
    subQuery: false,
    raw: true,
  });
  return rows.map(tag => tag.name);
}

function buildSuggestionWhere(user, ancestorIds, scope) {
  if (!user) {
    return { visibility: 'public' };
  }

  if (user.role === 'admin') {
    return {};
  }

  return {
    [Op.or]: [
      ...audience.matching(scope),
      { authorId: user.id, localAudience: { [Op.ne]: null } },
      { visibility: { [Op.in]: ['public', 'private'] } },
      { [Op.and]: [{ visibility: 'locals_only' }, { locationId: { [Op.in]: ancestorIds } }] },
    ],
  };
}

function homepageSuggestionOrder(homeId, ancestorIds) {
  const cutoff = sequelize.escape(new Date(Date.now() - RECENT_WINDOW));
  const recent = `"Suggestion"."createdAt" >= ${cutoff}`;
  // Match the home municipality, its prefecture and other towns in that prefecture.
  // Country-wide posts shouldn't get a local boost just because they're ancestors.
  const areas = ancestorIds.map(id => sequelize.escape(id)).join(',');
  const local = areas ? `CASE
    WHEN "Suggestion"."locationId" = ${sequelize.escape(homeId)} THEN 2
    WHEN "location"."type" = 'prefecture' AND "location"."id" IN (${areas}) THEN 1
    WHEN "location"."type" = 'municipality' AND "location"."parent_id" IN (
      SELECT id FROM "Locations" WHERE "type" = 'prefecture' AND id IN (${areas})
    ) THEN 1
    ELSE 0 END DESC,` : '';
  const engagement = `(
    (SELECT COALESCE(SUM(v."value"), 0) FROM "SuggestionVotes" v
      WHERE v."targetType" = 'suggestion' AND v."targetId" = "Suggestion"."id" AND v."updatedAt" >= ${cutoff})
    + (SELECT COUNT(DISTINCT s."authorId") FROM "Solutions" s
      WHERE s."suggestionId" = "Suggestion"."id" AND s."createdAt" >= ${cutoff})
  )`;
  const rank = `${local} ${engagement} DESC, "Suggestion"."createdAt" DESC, "Suggestion"."id" DESC`;
  // Give each topic one turn before repeats, without displacing fresh posts with old ones.
  return sequelize.literal(`(${recent}) DESC,
    CASE WHEN ROW_NUMBER() OVER (
      PARTITION BY (${recent}), LOWER(TRIM(COALESCE("Suggestion"."category", '')))
      ORDER BY ${rank}
    ) = 1 THEN 0 ELSE 1 END, ${rank}`);
}

async function getTopSuggestions(user, locationId) {
  const profile = user && (!locationId || user.role !== 'admin')
    ? await User.findByPk(user.id, { attributes: ['homeLocationId'] })
    : null;
  const homeId = profile?.homeLocationId;
  const ancestorIds = homeId ? await getAncestorLocationIds(homeId, true) : [];
  const scope = await audience.areas(user?.id);
  const where = buildSuggestionWhere(user, ancestorIds, scope);
  where.type = { [Op.ne]: 'legislative_initiative' };
  if (locationId) where.locationId = { [Op.in]: await getDescendantLocationIds(locationId, true) };
  const voteScore = sequelize.literal(`(
    SELECT COALESCE(SUM("value"), 0)
    FROM "SuggestionVotes"
    WHERE "SuggestionVotes"."targetType" = 'suggestion'
      AND "SuggestionVotes"."targetId" = "Suggestion"."id"
  )`);
  const upvotes = sequelize.literal(`(
    SELECT COUNT(*)
    FROM "SuggestionVotes"
    WHERE "SuggestionVotes"."targetType" = 'suggestion'
      AND "SuggestionVotes"."targetId" = "Suggestion"."id"
      AND "SuggestionVotes"."value" = 1
  )`);
  const downvotes = sequelize.literal(`(
    SELECT COUNT(*)
    FROM "SuggestionVotes"
    WHERE "SuggestionVotes"."targetType" = 'suggestion'
      AND "SuggestionVotes"."targetId" = "Suggestion"."id"
      AND "SuggestionVotes"."value" = -1
  )`);

  const rows = await Suggestion.findAll({
    where,
    include: [
      { model: User, as: 'author', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
      {
        model: Organization,
        as: 'organization',
        attributes: ['id', 'name', 'slug', 'type', 'logo', 'isVerified'],
        required: false,
      },
      { model: Location, as: 'location', attributes: ['id', 'name', 'slug', 'imageUrl'], required: false },
    ],
    attributes: {
      include: [
        [voteScore, 'score'],
        [upvotes, 'upvotes'],
        [downvotes, 'downvotes'],
      ],
    },
    order: locationId ? [['createdAt', 'DESC']] : homepageSuggestionOrder(homeId, ancestorIds),
    limit: 3,
  });

  const suggestions = rows.map((row) => {
    const data = row.toJSON();
    if (data.localAudience) data.localEligible = audience.eligible(data, scope);
    if (shouldHideSuggestionAuthor(data, user)) {
      data.author = null;
      delete data.authorId;
    }
    return {
      ...data,
      score: Number(data.score) || 0,
      upvotes: Number(data.upvotes) || 0,
      downvotes: Number(data.downvotes) || 0,
      myVote: null,
      myVoteIdentityVisibility: null,
      publicVoters: { up: [], down: [] },
    };
  });

  if (user && suggestions.length > 0) {
    const votes = await SuggestionVote.findAll({
      where: {
        userId: user.id,
        targetType: 'suggestion',
        targetId: { [Op.in]: suggestions.map((suggestion) => suggestion.id) },
      },
      attributes: ['targetId', 'value', 'identityVisibility'],
      raw: true,
    });
    const voteMap = Object.fromEntries(votes.map((vote) => [vote.targetId, vote]));
    suggestions.forEach((suggestion) => {
      const vote = voteMap[suggestion.id];
      if (vote) {
        suggestion.myVote = vote.value;
        suggestion.myVoteIdentityVisibility = vote.identityVisibility;
      }
    });
  }

  return attachTags('suggestion', suggestions);
}

async function getPrefectures() {
  const greece = await locationService.getLocations({ type: 'country', code: 'GR', limit: 1 });
  if (!greece.success) throw new Error('Locations unavailable');
  const greeceId = greece.locations?.length > 0 ? greece.locations[0].id : null;
  if (!greeceId) return [];

  const prefectures = await locationService.getLocations({
    type: 'prefecture',
    parent_id: greeceId,
    limit: 50,
  });
  if (!prefectures.success) throw new Error('Locations unavailable');
  return prefectures.locations || [];
}

async function getRandomSupportersForManifests(manifestIds) {
  if (!manifestIds.length) return {};

  const rows = await sequelize.query(
    `SELECT *
     FROM (
       SELECT
         ma."manifestId" AS "manifestId",
         u."id" AS "id",
         u."username" AS "username",
         u."firstNameNative" AS "firstName",
         u."lastNameNative" AS "lastName",
         u."avatar" AS "avatar",
         u."avatarColor" AS "avatarColor",
         u."displayBadgeSlug" AS "displayBadgeSlug",
         u."displayBadgeTier" AS "displayBadgeTier",
         ROW_NUMBER() OVER (PARTITION BY ma."manifestId" ORDER BY RANDOM()) AS rn
       FROM "ManifestAcceptances" ma
       JOIN "Users" u ON u."id" = ma."userId"
       WHERE ma."manifestId" IN (:manifestIds)
     ) ranked
     WHERE rn <= :limit`,
    {
      replacements: { manifestIds, limit: HOMEPAGE_SUPPORTERS_LIMIT },
      type: QueryTypes.SELECT,
    }
  );

  return rows.reduce((acc, row) => {
    if (!acc[row.manifestId]) acc[row.manifestId] = [];
    acc[row.manifestId].push({
      id: row.id,
      username: row.username,
      firstName: row.firstName,
      lastName: row.lastName,
      avatar: row.avatar,
      avatarColor: row.avatarColor,
      displayBadgeSlug: row.displayBadgeSlug || null,
      displayBadgeTier: row.displayBadgeTier || null,
    });
    return acc;
  }, {});
}

async function getManifestData() {
  const manifests = await Manifest.findAll({
    where: { isActive: true },
    order: [['displayOrder', 'ASC'], ['createdAt', 'ASC']],
    attributes: {
      include: [
        [
          sequelize.literal(
            '(SELECT COUNT(*) FROM "ManifestAcceptances" WHERE "ManifestAcceptances"."manifestId" = "Manifest"."id")'
          ),
          'supportersCount',
        ],
      ],
    },
  });

  const supportersByManifestId = await getRandomSupportersForManifests(manifests.map((manifest) => manifest.id));
  return manifests.map((manifest) => ({
    ...manifest.toJSON(),
    supportersCount: parseInt(manifest.get('supportersCount'), 10) || 0,
    randomSupporters: supportersByManifestId[manifest.id] || [],
  }));
}

async function getFeaturedPoll(featuredConfig, user, req) {
  if (!featuredConfig?.enabled || !featuredConfig.pollId) return null;
  const result = await pollService.getPollById(
    featuredConfig.pollId,
    user,
    getGuestVoterId(req)
  );
  return result.success ? result.data : null;
}

function getActiveLocations() {
  // A poll can reference the same place directly and through LocationLinks.
  return sequelize.query(`
    WITH poll_places AS (
      SELECT id, "locationId" FROM "Polls" WHERE "locationId" IS NOT NULL
      UNION
      SELECT entity_id, location_id FROM "LocationLinks" WHERE entity_type = 'poll'
    ), topics AS (
      SELECT pp."locationId", p."createdAt" FROM poll_places pp
      JOIN "Polls" p ON p.id = pp.id
      WHERE p.visibility = 'public' AND p.status = 'active'
        AND (p.deadline IS NULL OR p.deadline > :now)
      UNION ALL
      SELECT "locationId", "createdAt" FROM "Suggestions"
      WHERE visibility = 'public' AND status = 'open'
      UNION ALL
      SELECT "locationId", "createdAt" FROM "CivicQuestions"
      WHERE visibility = 'public' AND status = 'open'
        AND (deadline IS NULL OR deadline > :now)
    )
    SELECT l.id, l.slug, l.name, l.name_local, l."imageUrl", CAST(COUNT(*) AS INTEGER) AS "topicCount"
    FROM topics t JOIN "Locations" l ON l.id = t."locationId"
    GROUP BY l.id
    ORDER BY COUNT(*) DESC, MAX(t."createdAt") DESC, l.id
    LIMIT 3
  `, { replacements: { now: new Date() }, type: QueryTypes.SELECT });
}

// Sections are independently recoverable. Keep this allowlist shared with the controller.
const HOMEPAGE_SECTIONS = require('../../config/homepageSections.json');

async function listData(promise, key) {
  const result = await promise;
  if (!result?.success) throw new Error('Section unavailable');
  return result.data?.[key] || [];
}

function pollTitleWords(title) {
  return title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ').match(/[\p{L}\p{N}]+/gu) || [];
}

function isSamePollQuestion(first, second) {
  const firstWords = pollTitleWords(first.title);
  const secondWords = pollTitleWords(second.title);
  if (firstWords.join(' ') === secondWords.join(' ')) return true;
  if (first.category !== second.category) return false;

  // Questions about the same topic can differ by a single word, such as allow or prohibit.
  const firstKeywords = new Set(firstWords.filter(word => word.length >= 4));
  const secondKeywords = new Set(secondWords.filter(word => word.length >= 4));
  const shared = [...firstKeywords].filter(word => secondKeywords.has(word)).length;
  return shared >= 4 && shared / Math.max(firstKeywords.size, secondKeywords.size) >= 0.8;
}

async function getHomepagePolls(req, user, locationId) {
  const load = filters => listData(pollService.getAllPolls(filters, user, getGuestVoterId(req)), 'polls');
  if (locationId) return load({ limit: 3, openOnly: true, locationId });

  const filters = { limit: HOMEPAGE_POLL_CANDIDATES, openOnly: true };
  const [popular, newest] = await Promise.all([load({ ...filters, sort: 'popular' }), load(filters)]);
  const selected = [];
  const isDistinct = candidate => selected.every(poll => poll.id !== candidate.id && !isSamePollQuestion(poll, candidate));
  for (const poll of popular) {
    if (isDistinct(poll)) selected.push(poll);
    if (selected.length === 2) break;
  }

  const recentCutoff = Date.now() - RECENT_WINDOW;
  const recent = newest.find(poll => new Date(poll.createdAt).getTime() >= recentCutoff && isDistinct(poll));
  if (recent) {
    selected.push({ ...recent, homepagePlacement: 'recent' });
  } else {
    const nextPopular = popular.find(isDistinct);
    if (nextPopular) selected.push(nextPopular);
  }
  return selected;
}

async function buildHomepagePayload(req, sections = HOMEPAGE_SECTIONS) {
  const user = req.user ? { id: req.user.id, role: req.user.role } : null;
  const locationId = req.query.locationId ? Number(req.query.locationId) : null;
  // Share settings only within this request; never cache personalized payloads.
  let settingsPromise;
  const settings = () => (settingsPromise ||= getOrCreateSettings());
  const loadNews = (filters = {}) => listData(articleService.getAllArticles({
    status: 'published', type: 'news', newsApproved: true, orderBy: 'newsApprovedAt', order: 'desc', limit: 3, page: 1,
    ...(locationId ? { locationId } : {}),
    ...filters,
    ...(filters.category && { limit: 4 }),
  }, user, filters.category ? 'category' : 'banner'), 'articles');
  const loaders = {
    latestAnalysis: () => listData(articleService.getAllArticles({ status: 'published', type: 'analysis', orderBy: 'publishedAt', order: 'desc', limit: 1, page: 1 }, user), 'articles'),
    latestArticles: () => listData(articleService.getAllArticles({ status: 'published', type: 'articles', orderBy: 'createdAt', order: 'desc', limit: 3, page: 1, ...(locationId ? { locationId } : {}) }, user), 'articles'),
    latestNews: () => loadNews(),
    latestGreekNews: () => loadNews({ category: 'Ελλάδα' }),
    latestWorldNews: () => loadNews({ category: 'Κόσμος' }),
    videos: () => listData(articleService.getAllArticles({ type: 'video', status: 'published', limit: 3, orderBy: 'createdAt', order: 'desc' }, user), 'articles'),
    polls: () => getHomepagePolls(req, user, locationId),
    suggestions: () => getTopSuggestions(user, locationId),
    prefectures: getPrefectures,
    activeLocations: getActiveLocations,
    tags: async () => {
      const [article, suggestion, poll] = await Promise.all(['article', 'suggestion', 'poll'].map(getTopTags));
      return { article, suggestion, poll };
    },
    homepageSettings: settings,
    featuredPoll: async () => getFeaturedPoll((await settings()).featuredPoll, user, req),
    manifestData: getManifestData,
  };
  const results = await Promise.allSettled(sections.map(section => Promise.resolve().then(loaders[section])));
  const data = {};
  const errors = {};
  results.forEach((result, index) => {
    const section = sections[index];
    if (result.status === 'fulfilled') data[section] = result.value;
    else {
      errors[section] = 'unavailable';
      console.error('Homepage section failed:', section, result.reason?.message);
    }
  });
  const banner = data.latestNews?.find(item => item.newsPlacement === 'breaking');
  for (const section of ['latestGreekNews', 'latestWorldNews']) {
    if (data[section]) data[section] = data[section].filter(item => item.id !== banner?.id).slice(0, 3);
  }
  return { data, errors };
}

module.exports = { buildHomepagePayload, HOMEPAGE_SECTIONS };
