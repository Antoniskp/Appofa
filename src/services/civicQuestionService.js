'use strict';
const { logFailure } = require('../utils/logFailure');

const audience = require('./pollAudience');
const { Op } = require('sequelize');
const { decisionStage, decisionWhere, validateDecision } = require('./civicDecision');
const {
  CivicQuestion,
  CivicQuestionVote,
  User,
  Location,
  sequelize,
} = require('../models');
const {
  normalizeRequiredText,
  normalizeOptionalText,
  normalizeEnum,
  normalizeUrl,
  normalizeBoolean,
} = require('../utils/validators');
const { getAncestorLocationIds, getDescendantLocationIds } = require('../utils/locationUtils');

const SOURCE_TYPES = ['parliament', 'european_commission', 'municipal_council', 'regional_council', 'other'];
const CIVIC_QUESTION_STATUSES = ['open', 'closed', 'archived'];
const CIVIC_QUESTION_VISIBILITIES = ['public', 'private', 'locals_only'];
const CIVIC_QUESTION_VOTE_RESTRICTIONS = ['authenticated', 'locals_only'];
const CIVIC_QUESTION_RESULTS_VISIBILITIES = ['always', 'after_vote', 'after_deadline'];
const CIVIC_QUESTION_CHOICES = ['agree', 'disagree', 'present'];
const CIVIC_QUESTION_SORT_OPTIONS = ['newest', 'closing_soon', 'most_voted'];

const CHOICE_ORDER = ['agree', 'disagree', 'present'];

function votingError(question) {
  if (question.status !== 'open') return 'Voting is closed for this civic question.';
  if (question.deadline && new Date(question.deadline) <= new Date()) return 'Voting deadline has passed for this civic question.';
  return null;
}

const requiresLocation = (visibility, voteRestriction) =>
  visibility === 'locals_only' || voteRestriction === 'locals_only';

const parsePositiveInteger = (value) => {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const normalizeLikeSearchTerm = (value) => String(value).replace(/[\\%_]/g, '').trim();

const normalizeDate = (value, fieldLabel) => {
  if (value === undefined) return { value: undefined };
  if (value === null || value === '') return { value: null };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { error: `${fieldLabel} must be a valid date.` };
  }
  return { value: date };
};

const getUserRecord = async (user) => {
  if (!user?.id) return null;
  return User.findByPk(user.id, { attributes: ['id', 'homeLocationId', 'role'] });
};

const hasLocalAccess = async (user, locationId) => {
  if (!locationId) return false;
  if (!user) return false;

  const userRecord = await getUserRecord(user);
  if (!userRecord?.homeLocationId) return false;

  const ancestorIds = await getAncestorLocationIds(userRecord.homeLocationId, true);
  return ancestorIds.includes(locationId);
};

const canViewQuestion = async (question, user) => {
  if (question.visibility === 'public') return true;
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (question.visibility === 'private') return true;
  if (question.visibility === 'locals_only') {
    if (question.localAudience && (question.creatorId === user.id || audience.eligible(question, await audience.areas(user.id)))) return true;
    return hasLocalAccess(user, question.locationId);
  }
  return false;
};

const buildVisibilityWhere = async (user, scope) => {
  if (!user) return { visibility: 'public' };
  if (user.role === 'admin') return {};
  const record = await getUserRecord(user);
  const ids = await getAncestorLocationIds(record?.homeLocationId, true);
  return { [Op.or]: [
    { visibility: { [Op.in]: ['public', 'private'] } },
    { locationId: { [Op.in]: ids } },
    { creatorId: user.id, localAudience: { [Op.ne]: null } },
    ...audience.matching(scope ?? await audience.areas(user.id)),
  ] };
};

const parseLocation = async (locationId) => {
  if (locationId === undefined) return { value: undefined };
  if (locationId === null || locationId === '') return { value: null };

  const parsedLocationId = parsePositiveInteger(locationId);
  if (!parsedLocationId) {
    return { error: 'Invalid locationId.' };
  }

  const location = await Location.findByPk(parsedLocationId, { attributes: ['id'] });
  if (!location) {
    return { error: 'Location not found.' };
  }

  return { value: parsedLocationId };
};

const attachVoteData = async (question, userId = null) => {
  const questionId = question.id;

  const voteRows = await CivicQuestionVote.findAll({
    attributes: [
      'choice',
      [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
    ],
    where: { civicQuestionId: questionId },
    group: ['choice'],
    raw: true,
  });

  const voteCounts = CHOICE_ORDER.reduce((acc, choice) => {
    acc[choice] = 0;
    return acc;
  }, {});

  for (const row of voteRows) {
    voteCounts[row.choice] = parseInt(row.count, 10) || 0;
  }

  const totalVotes = Object.values(voteCounts).reduce((sum, count) => sum + count, 0);
  const percentages = CHOICE_ORDER.reduce((acc, choice) => {
    acc[choice] = totalVotes > 0 ? Number(((voteCounts[choice] / totalVotes) * 100).toFixed(1)) : 0;
    return acc;
  }, {});

  let myVote = null;
  if (userId) {
    const existing = await CivicQuestionVote.findOne({
      where: { civicQuestionId: questionId, userId },
      attributes: ['choice'],
    });
    myVote = existing?.choice || null;
  }

  return {
    ...question,
    decisionStage: decisionStage(question),
    voteCounts,
    totalVotes,
    percentages,
    myVote,
  };
};

const canViewResults = async (question, user) => {
  if (!question) return false;
  if (user && (user.role === 'admin' || question.creatorId === user.id)) return true;

  if (question.resultsVisibility === 'always') return true;
  if (question.resultsVisibility === 'after_deadline') {
    const isClosedStatus = question.status === 'closed' || question.status === 'archived';
    const deadlinePassed = Boolean(question.deadline) && new Date(question.deadline) <= new Date();
    return isClosedStatus || deadlinePassed;
  }

  if (question.resultsVisibility === 'after_vote') {
    if (!user?.id) return false;
    const existing = await CivicQuestionVote.findOne({
      where: { civicQuestionId: question.id, userId: user.id },
      attributes: ['id'],
    });
    return Boolean(existing);
  }

  return false;
};

const validateSourceContext = (payload) => {
  const value = {};
  for (const [key, maxLength] of [['officialTitle', 3000], ['sourceStatus', 255]]) {
    if (payload[key] === undefined) continue;
    const result = normalizeOptionalText(payload[key], key, 2, maxLength);
    if (result.error) return result;
    value[key] = result.value;
  }
  if (payload.sourceCheckedAt !== undefined) {
    const result = normalizeDate(payload.sourceCheckedAt, 'Source checked at');
    if (result.error) return result;
    value.sourceCheckedAt = result.value;
  }
  return { value };
};

const validateCreatePayload = async (payload) => {
  const sourceContext = validateSourceContext(payload);
  if (sourceContext.error) return sourceContext;
  const titleResult = normalizeRequiredText(payload.title, 'Title', 5, 200);
  if (titleResult.error) return titleResult;

  const originalLinkResult = normalizeUrl(payload.originalLink, 'Original link', false);
  if (originalLinkResult.error) return originalLinkResult;

  const sourceTypeResult = normalizeEnum(payload.sourceType || 'other', SOURCE_TYPES, 'Source type');
  if (sourceTypeResult.error) return sourceTypeResult;

  const sourceNameResult = normalizeOptionalText(payload.sourceName, 'Source name', 2, 200);
  if (sourceNameResult.error) return sourceNameResult;

  const simplifiedResult = normalizeOptionalText(payload.simplified, 'Simplified text', 3, 20000);
  if (simplifiedResult.error) return simplifiedResult;

  const prosResult = normalizeOptionalText(payload.pros, 'Pros', 3, 20000);
  if (prosResult.error) return prosResult;

  const consResult = normalizeOptionalText(payload.cons, 'Cons', 3, 20000);
  if (consResult.error) return consResult;

  const dateAskedResult = normalizeDate(payload.dateAsked, 'Date asked');
  if (dateAskedResult.error) return dateAskedResult;

  const deadlineResult = normalizeDate(payload.deadline, 'Deadline');
  if (deadlineResult.error) return deadlineResult;

  const statusResult = normalizeEnum(payload.status || 'open', CIVIC_QUESTION_STATUSES, 'Status');
  if (statusResult.error) return statusResult;

  const locationResult = await parseLocation(payload.locationId);
  if (locationResult.error) return locationResult;

  const visibilityResult = normalizeEnum(payload.visibility || 'public', CIVIC_QUESTION_VISIBILITIES, 'Visibility');
  if (visibilityResult.error) return visibilityResult;

  const voteRestrictionResult = normalizeEnum(payload.voteRestriction || 'authenticated', CIVIC_QUESTION_VOTE_RESTRICTIONS, 'Vote restriction');
  if (voteRestrictionResult.error) return voteRestrictionResult;

  const resultsVisibilityResult = normalizeEnum(payload.resultsVisibility || 'always', CIVIC_QUESTION_RESULTS_VISIBILITIES, 'Results visibility');
  if (resultsVisibilityResult.error) return resultsVisibilityResult;

  const categoryResult = normalizeOptionalText(payload.category, 'Category', 2, 100);
  if (categoryResult.error) return categoryResult;

  const officialIdentifierResult = normalizeOptionalText(payload.officialIdentifier, 'Official identifier', 2, 120);
  if (officialIdentifierResult.error) return officialIdentifierResult;

  const commissionRequirementResult = normalizeOptionalText(payload.commissionRequirement, 'Commission requirement', 2, 300);
  if (commissionRequirementResult.error) return commissionRequirementResult;

  const commentsEnabledResult = normalizeBoolean(payload.commentsEnabled, 'commentsEnabled');
  if (commentsEnabledResult.error) return commentsEnabledResult;

  const commentsLockedResult = normalizeBoolean(payload.commentsLocked, 'commentsLocked');
  if (commentsLockedResult.error) return commentsLockedResult;

  if (requiresLocation(visibilityResult.value, voteRestrictionResult.value) && !locationResult.value) {
    return { error: 'Location is required for local-only civic questions.' };
  }

  return {
    value: {
      ...sourceContext.value,
      title: titleResult.value,
      originalLink: originalLinkResult.value,
      sourceType: sourceTypeResult.value,
      sourceName: sourceNameResult.value,
      simplified: simplifiedResult.value,
      pros: prosResult.value,
      cons: consResult.value,
      dateAsked: dateAskedResult.value,
      deadline: deadlineResult.value,
      status: statusResult.value,
      locationId: locationResult.value,
      visibility: visibilityResult.value,
      voteRestriction: voteRestrictionResult.value,
      resultsVisibility: resultsVisibilityResult.value,
      category: categoryResult.value,
      officialIdentifier: officialIdentifierResult.value,
      commissionRequirement: commissionRequirementResult.value,
      commentsEnabled: commentsEnabledResult.value ?? true,
      commentsLocked: commentsLockedResult.value ?? false,
    },
  };
};

const validateUpdatePayload = async (payload) => {
  const sourceContext = validateSourceContext(payload);
  if (sourceContext.error) return sourceContext;
  const updates = { ...sourceContext.value };

  if (payload.title !== undefined) {
    const result = normalizeRequiredText(payload.title, 'Title', 5, 200);
    if (result.error) return result;
    updates.title = result.value;
  }

  if (payload.originalLink !== undefined) {
    const result = normalizeUrl(payload.originalLink, 'Original link', false);
    if (result.error) return result;
    updates.originalLink = result.value;
  }

  if (payload.sourceType !== undefined) {
    const result = normalizeEnum(payload.sourceType, SOURCE_TYPES, 'Source type');
    if (result.error) return result;
    updates.sourceType = result.value;
  }

  if (payload.sourceName !== undefined) {
    const result = normalizeOptionalText(payload.sourceName, 'Source name', 2, 200);
    if (result.error) return result;
    updates.sourceName = result.value;
  }

  if (payload.simplified !== undefined) {
    const result = normalizeOptionalText(payload.simplified, 'Simplified text', 3, 20000);
    if (result.error) return result;
    updates.simplified = result.value;
  }

  if (payload.pros !== undefined) {
    const result = normalizeOptionalText(payload.pros, 'Pros', 3, 20000);
    if (result.error) return result;
    updates.pros = result.value;
  }

  if (payload.cons !== undefined) {
    const result = normalizeOptionalText(payload.cons, 'Cons', 3, 20000);
    if (result.error) return result;
    updates.cons = result.value;
  }

  if (payload.dateAsked !== undefined) {
    const result = normalizeDate(payload.dateAsked, 'Date asked');
    if (result.error) return result;
    updates.dateAsked = result.value;
  }

  if (payload.deadline !== undefined) {
    const result = normalizeDate(payload.deadline, 'Deadline');
    if (result.error) return result;
    updates.deadline = result.value;
  }

  if (payload.status !== undefined) {
    const result = normalizeEnum(payload.status, CIVIC_QUESTION_STATUSES, 'Status');
    if (result.error) return result;
    updates.status = result.value;
  }

  if (payload.locationId !== undefined) {
    const result = await parseLocation(payload.locationId);
    if (result.error) return result;
    updates.locationId = result.value;
  }

  if (payload.visibility !== undefined) {
    const result = normalizeEnum(payload.visibility, CIVIC_QUESTION_VISIBILITIES, 'Visibility');
    if (result.error) return result;
    updates.visibility = result.value;
  }

  if (payload.voteRestriction !== undefined) {
    const result = normalizeEnum(payload.voteRestriction, CIVIC_QUESTION_VOTE_RESTRICTIONS, 'Vote restriction');
    if (result.error) return result;
    updates.voteRestriction = result.value;
  }

  if (payload.resultsVisibility !== undefined) {
    const result = normalizeEnum(payload.resultsVisibility, CIVIC_QUESTION_RESULTS_VISIBILITIES, 'Results visibility');
    if (result.error) return result;
    updates.resultsVisibility = result.value;
  }

  if (payload.category !== undefined) {
    const result = normalizeOptionalText(payload.category, 'Category', 2, 100);
    if (result.error) return result;
    updates.category = result.value;
  }

  if (payload.officialIdentifier !== undefined) {
    const result = normalizeOptionalText(payload.officialIdentifier, 'Official identifier', 2, 120);
    if (result.error) return result;
    updates.officialIdentifier = result.value;
  }

  if (payload.commissionRequirement !== undefined) {
    const result = normalizeOptionalText(payload.commissionRequirement, 'Commission requirement', 2, 300);
    if (result.error) return result;
    updates.commissionRequirement = result.value;
  }

  if (payload.commentsEnabled !== undefined) {
    const result = normalizeBoolean(payload.commentsEnabled, 'commentsEnabled');
    if (result.error) return result;
    updates.commentsEnabled = result.value;
  }

  if (payload.commentsLocked !== undefined) {
    const result = normalizeBoolean(payload.commentsLocked, 'commentsLocked');
    if (result.error) return result;
    updates.commentsLocked = result.value;
  }

  return { value: updates };
};

const visibleVoteData = async (question, user, scope) => {
  const data = await attachVoteData(question, user?.id);
  if (question.localAudience) data.localEligible = audience.eligible(question, scope ?? await audience.areas(user?.id));
  data.canViewResults = await canViewResults(question, user);
  if (!data.canViewResults) {
    data.voteCounts = null;
    data.totalVotes = null;
    data.percentages = null;
  }
  return data;
};

const countrySlugs = { GR: 'greece', RO: 'romania', CY: 'cyprus' };

async function civicCountryWhere(code) {
  if (typeof code !== 'string' || !Object.hasOwn(countrySlugs, code)) return {};
  const root = await Location.findOne({
    attributes: ['id'],
    where: { type: 'country', [Op.or]: [{ code }, { slug: countrySlugs[code] }] },
  });
  const ids = root ? await getDescendantLocationIds(root.id, true) : [];
  const located = { locationId: { [Op.in]: ids } };
  // Legacy questions predate country tagging and belong to the Greek directory.
  return code === 'GR' ? { [Op.or]: [located, { locationId: null }] } : located;
}

// Resolve only the current page, one query per level for all its locations.
async function labelCountries(questions) {
  const locations = new Map();
  let ids = [...new Set(questions.map(q => q.locationId).filter(Boolean))];
  while (ids.length) {
    const rows = await Location.findAll({
      where: { id: ids }, attributes: ['id', 'type', 'parent_id', 'code', 'slug'], raw: true,
    });
    for (const row of rows) locations.set(row.id, row);
    ids = [...new Set(rows.filter(row => row.type !== 'country').map(row => row.parent_id)
      .filter(id => id && !locations.has(id)))];
  }
  for (const question of questions) {
    let area = locations.get(question.locationId);
    const visited = new Set();
    while (area && area.type !== 'country' && !visited.has(area.id)) {
      visited.add(area.id);
      area = locations.get(area.parent_id);
    }
    if (!question.locationId) question.countryCode = 'GR';
    else if (area?.type === 'country') {
      question.countryCode = area.code || Object.keys(countrySlugs).find(code => countrySlugs[code] === area.slug);
    }
  }
}

// Aggregate before pagination and before applying the selected destination.
const questionScopes = async (where, locationInclude, countryCode) => {
  const fields = ['id', 'slug', 'type', 'code', 'name', 'name_local'];
  const rows = await CivicQuestion.findAll({
    where,
    attributes: ['sourceType', [sequelize.fn('COUNT', sequelize.col('CivicQuestion.id')), 'total']],
    include: [{ ...locationInclude, attributes: fields }],
    group: ['CivicQuestion.sourceType', ...fields.map(field => 'location.' + field)],
    raw: true,
    nest: true,
  });
  const scopes = { all: 0, parliament: 0, ithaca: 0, other: 0, locations: [] };
  const areas = new Map();
  for (const { sourceType, location, total } of rows) {
    const count = Number(total);
    scopes.all += count;
    if (sourceType === 'parliament' && (!location.id ||
      (location.type === 'country' && (countryCode || location.slug === 'greece' || location.code === 'GR')))) {
      scopes.parliament += count;
    }
    if (location.slug === 'ithaca' && location.type === 'municipality') {
      scopes.ithaca += count;
    } else if (['municipality', 'prefecture', 'electoral_district'].includes(location.type)) {
      const area = areas.get(location.id) || { ...location, count: 0 };
      area.count += count;
      areas.set(location.id, area);
      scopes.other += count;
    }
  }
  scopes.locations = [...areas.values()];
  return scopes;
};

const listCivicQuestions = async (query, user) => {
  try {
    const page = Math.max(1, parsePositiveInteger(query.page) || 1);
    const limit = Math.min(50, Math.max(1, parsePositiveInteger(query.limit) || 12));
    const offset = (page - 1) * limit;

    const where = {};

    if (query.parliamentaryConsultations === 'true') {
      where.parliamentaryConsultation = { [Op.ne]: null };
    }
    if (query.parliamentaryConsultations === 'true' || query.publicOnly === 'true') {
      where.visibility = 'public';
    }

    const statusFilter = normalizeEnum(query.status, CIVIC_QUESTION_STATUSES, 'Status');
    if (statusFilter.error) return { success: false, status: 400, message: statusFilter.error };
    if (statusFilter.value) where.status = statusFilter.value;
    const now = new Date();
    if (statusFilter.value === 'open') {
      where[Op.and] = [{ [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: now } }] }];
    } else if (statusFilter.value === 'closed') {
      delete where.status;
      where[Op.and] = [{ [Op.or]: [{ status: 'closed' }, { status: 'open', deadline: { [Op.lte]: now } }] }];
    }
    if (query.closingSoon === 'true') {
      where.status = 'open';
      where.deadline = { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + 72 * 60 * 60 * 1000) };
    }
    const scope = await audience.areas(user?.id);
    if (query.myArea === 'true') {
      const record = await getUserRecord(user);
      const ids = await getAncestorLocationIds(record?.homeLocationId, true);
      const matches = audience.matching(scope);
      if (!ids.length && !matches.length) return { success: false, status: 400, message: 'Δήλωσε πρώτα την περιοχή σου.' };
      where[Op.and] = [...(where[Op.and] || []), { [Op.or]: [{ locationId: { [Op.in]: ids } }, ...matches] }];
    }

    const decision = normalizeEnum(query.decision, ['pending', 'decided', 'postponed'], 'Decision');
    if (decision.error) return { success: false, status: 400, message: decision.error };
    if (decision.value) where[Op.and] = [...(where[Op.and] || []), decisionWhere(decision.value)];

    const sourceTypeFilter = normalizeEnum(query.sourceType, SOURCE_TYPES, 'Source type');
    if (sourceTypeFilter.error) return { success: false, status: 400, message: sourceTypeFilter.error };
    if (sourceTypeFilter.value) where.sourceType = sourceTypeFilter.value;

    const sortByFilter = normalizeEnum(query.sortBy || query.sort, CIVIC_QUESTION_SORT_OPTIONS, 'Sort');
    if (sortByFilter.error) return { success: false, status: 400, message: sortByFilter.error };
    const sortBy = sortByFilter.value || 'newest';

    const destination = {};
    if (query.scope === 'parliament') {
      destination.sourceType = 'parliament';
      destination[Op.or] = [
        { locationId: null },
        query.countryCode ? { '$location.type$': 'country' }
          : { '$location.type$': 'country', [Op.or]: [{ '$location.slug$': 'greece' }, { '$location.code$': 'GR' }] },
      ];
    }
    if (query.locationId !== undefined) {
      const locationId = parsePositiveInteger(query.locationId);
      if (!locationId) return { success: false, status: 400, message: 'Invalid locationId.' };
      destination.locationId = query.locationScope === 'tree'
        ? { [Op.in]: await getDescendantLocationIds(locationId, true) }
        : locationId;
    }

    if (query.category) {
      const category = normalizeLikeSearchTerm(query.category);
      if (category) {
        where.category = { [Op.like]: `%${category}%` };
      }
    }

    if (query.search) {
      const search = normalizeLikeSearchTerm(query.search);
      if (search) {
        const searchOperator = sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
        where[Op.or] = [
          { title: { [searchOperator]: `%${search}%` } },
          { officialTitle: { [searchOperator]: `%${search}%` } },
          { simplified: { [searchOperator]: `%${search}%` } },
          { decisionSummary: { [searchOperator]: `%${search}%` } },
          { sourceName: { [searchOperator]: `%${search}%` } },
        ];
      }
    }

    const include = [
      { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
      { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
    ];

    if (query.location) {
      const locationSearch = normalizeLikeSearchTerm(query.location);
      if (locationSearch) {
        include[1].required = true;
        include[1].where = {
          name: { [Op.like]: `%${locationSearch}%` },
        };
      }
    }

    const country = await civicCountryWhere(query.countryCode);
    if (Reflect.ownKeys(country).length) where[Op.and] = [...(where[Op.and] || []), country];
    const visibilityWhere = await buildVisibilityWhere(user, scope);
    const baseWhere = Reflect.ownKeys(visibilityWhere).length > 0
      ? { [Op.and]: [where, visibilityWhere] }
      : where;
    const scopes = query.includeScopes === 'true' ? await questionScopes(baseWhere, include[1], query.countryCode) : undefined;
    const fullWhere = { [Op.and]: [baseWhere, destination] };

    if (sortBy === 'most_voted') {
      const allRows = await CivicQuestion.findAll({
        where: fullWhere,
        include,
        order: [['createdAt', 'DESC']],
      });

      const allEnriched = await Promise.all(allRows.map((row) => visibleVoteData(row.toJSON(), user, scope)));
      allEnriched.sort((a, b) => {
        if ((b.totalVotes || 0) !== (a.totalVotes || 0)) {
          return (b.totalVotes || 0) - (a.totalVotes || 0);
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

      const paged = allEnriched.slice(offset, offset + limit);
      const total = allEnriched.length;
      if (query.countryCode === 'ALL') await labelCountries(paged);

      return {
        success: true,
        status: 200,
        data: {
          scopes,
          civicQuestions: paged,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
          },
        },
      };
    }

    const order = sortBy === 'closing_soon'
      ? [
          [sequelize.literal("CASE WHEN status = 'open' AND deadline IS NOT NULL AND deadline > CURRENT_TIMESTAMP THEN 0 WHEN status = 'open' THEN 1 ELSE 2 END"), 'ASC'],
          ['deadline', 'ASC'],
          ['createdAt', 'DESC'],
        ]
      : [
          [sequelize.fn('COALESCE', sequelize.col('CivicQuestion.dateAsked'), sequelize.col('CivicQuestion.createdAt')), 'DESC'],
          ['createdAt', 'DESC'],
          ['id', 'DESC'],
        ];

    const { rows, count } = await CivicQuestion.findAndCountAll({
      where: fullWhere,
      include,
      order,
      limit,
      offset,
      distinct: true,
    });

    const enriched = await Promise.all(rows.map((row) => visibleVoteData(row.toJSON(), user, scope)));
    if (query.countryCode === 'ALL') await labelCountries(enriched);

    return {
      success: true,
      status: 200,
      data: {
        scopes,
        civicQuestions: enriched,
        pagination: {
          total: count,
          page,
          limit,
          totalPages: Math.ceil(count / limit),
        },
      },
    };
  } catch (error) {
    logFailure('List civic questions error:', error);
    return { success: false, status: 500, message: 'Error fetching civic questions.' };
  }
};

const getCivicQuestionCategories = async (user, countryCode) => {
  try {
    const rows = await CivicQuestion.findAll({
      attributes: ['category'],
      where: { [Op.and]: [await buildVisibilityWhere(user), await civicCountryWhere(countryCode)] },
      group: ['category'],
      raw: true,
    });
    const categories = [...new Set(rows.flatMap(({ category }) =>
      (category || '').split('/').map((part) => part.trim()).filter(Boolean)
    ))].sort((a, b) => a.localeCompare(b, 'el'));
    return { success: true, status: 200, data: categories };
  } catch (error) {
    logFailure('Civic question categories error:', error);
    return { success: false, status: 500, message: 'Error fetching categories.' };
  }
};

const getFeaturedCivicQuestion = async (user, countryCode) => {
  try {
    const now = new Date();
    const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const visibilityWhere = await buildVisibilityWhere(user);
    // Count first participation, not edits: changing a vote cannot boost an issue.
    const ranked = await CivicQuestionVote.findAll({
      attributes: ['civicQuestionId', [sequelize.fn('COUNT', sequelize.col('CivicQuestionVote.id')), 'recentParticipants']],
      where: { createdAt: { [Op.gte]: since, [Op.lte]: now } },
      include: [{
        model: CivicQuestion,
        as: 'civicQuestion',
        attributes: [],
        required: true,
        where: { [Op.and]: [visibilityWhere, await civicCountryWhere(countryCode), { status: 'open' }, { [Op.or]: [{ deadline: null }, { deadline: { [Op.gt]: now } }] }] },
      }],
      group: ['CivicQuestionVote.civicQuestionId'],
      order: [[sequelize.fn('COUNT', sequelize.col('CivicQuestionVote.id')), 'DESC'], ['civicQuestionId', 'DESC']],
      limit: 1,
      raw: true,
    });
    if (!ranked.length) return { success: true, status: 200, data: null };
    const question = await CivicQuestion.findByPk(ranked[0].civicQuestionId, {
      attributes: ['id', 'title', 'simplified', 'sourceType'],
    });
    return { success: true, status: 200, data: question ? {
      ...question.toJSON(), recentParticipants: Number(ranked[0].recentParticipants),
    } : null };
  } catch (error) {
    logFailure('Featured civic question error:', error);
    return { success: false, status: 500, message: 'Error fetching featured civic question.' };
  }
};

const getCivicQuestionById = async (id, user) => {
  try {
    const questionId = parsePositiveInteger(id);
    if (!questionId) {
      return { success: false, status: 400, message: 'Invalid civic question ID.' };
    }

    const question = await CivicQuestion.findByPk(questionId, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
      ],
    });

    if (!question) {
      return { success: false, status: 404, message: 'Civic question not found.' };
    }

    const plain = question.toJSON();
    const allowed = await canViewQuestion(plain, user);
    if (!allowed) {
      return { success: false, status: 403, message: 'Access denied.' };
    }

    return { success: true, status: 200, data: await visibleVoteData(plain, user) };
  } catch (error) {
    logFailure('Get civic question by ID error:', error);
    return { success: false, status: 500, message: 'Error fetching civic question.' };
  }
};

const createCivicQuestion = async (userId, payload, parliamentaryConsultation, role) => {
  try {
    const validated = await validateCreatePayload(payload);
    if (validated.error) {
      return { success: false, status: 400, message: validated.error };
    }

    const decision = validateDecision(payload, validated.value, {}, role);
    if (decision.error) return { success: false, status: 400, message: decision.error };
    const rules = audience.settings(payload, validated.value.voteRestriction);
    if (rules.error) return { success: false, status: 400, message: rules.error };
    const created = await CivicQuestion.create({
      ...validated.value,
      ...rules,
      creatorId: userId,
      parliamentaryConsultation,
    });

    const withIncludes = await CivicQuestion.findByPk(created.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
      ],
    });

    return {
      success: true,
      status: 201,
      data: await attachVoteData(withIncludes.toJSON(), userId),
    };
  } catch (error) {
    logFailure('Create civic question error:', error);
    return { success: false, status: 500, message: 'Error creating civic question.' };
  }
};

const updateCivicQuestion = async (id, userId, userRole, payload) => {
  try {
    const questionId = parsePositiveInteger(id);
    if (!questionId) {
      return { success: false, status: 400, message: 'Invalid civic question ID.' };
    }

    const question = await CivicQuestion.findByPk(questionId);
    if (!question) {
      return { success: false, status: 404, message: 'Civic question not found.' };
    }

    const canEdit = question.creatorId === userId || ['admin', 'moderator'].includes(userRole);
    if (!canEdit) {
      return { success: false, status: 403, message: 'Forbidden.' };
    }

    if (question.parliamentaryConsultation) {
      return { success: false, status: 409, message: 'Published consultation questions and voting rules are fixed.' };
    }

    const validated = await validateUpdatePayload(payload);
    if (validated.error) {
      return { success: false, status: 400, message: validated.error };
    }

    const decision = validateDecision(payload, validated.value, question.toJSON(), userRole);
    if (decision.error) return { success: false, status: 400, message: decision.error };
    const nextVisibility = validated.value.visibility !== undefined
      ? validated.value.visibility
      : question.visibility;
    const nextVoteRestriction = validated.value.voteRestriction !== undefined
      ? validated.value.voteRestriction
      : question.voteRestriction;
    const nextLocationId = validated.value.locationId !== undefined ? validated.value.locationId : question.locationId;
    if (requiresLocation(nextVisibility, nextVoteRestriction) && !nextLocationId) {
      return { success: false, status: 400, message: 'Location is required for local-only civic questions.' };
    }

    const rules = audience.settings(payload, nextVoteRestriction, question);
    if (rules.error) return { success: false, status: 400, message: rules.error };
    const changes = { ...validated.value, ...rules };
    const saved = await sequelize.transaction(async transaction => {
      const current = await CivicQuestion.findByPk(questionId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!current || current.updatedAt.getTime() !== question.updatedAt.getTime()) return false;
      if (audience.changesRules(current, changes) &&
        await CivicQuestionVote.count({ where: { civicQuestionId: questionId }, transaction })) return false;
      await current.update(changes, { transaction });
      return true;
    });
    if (!saved) return { success: false, status: 409, message: 'Η ερώτηση άλλαξε ή η συμμετοχή κλείδωσε μετά την πρώτη ψήφο.' };

    const withIncludes = await CivicQuestion.findByPk(question.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
      ],
    });

    return {
      success: true,
      status: 200,
      data: await attachVoteData(withIncludes.toJSON(), userId),
    };
  } catch (error) {
    logFailure('Update civic question error:', error);
    return { success: false, status: 500, message: 'Error updating civic question.' };
  }
};

const deleteCivicQuestion = async (id, userId, userRole) => {
  try {
    const questionId = parsePositiveInteger(id);
    if (!questionId) {
      return { success: false, status: 400, message: 'Invalid civic question ID.' };
    }

    const question = await CivicQuestion.findByPk(questionId);
    if (!question) {
      return { success: false, status: 404, message: 'Civic question not found.' };
    }

    const canDelete = ['admin', 'moderator'].includes(userRole)
      || (!question.parliamentaryConsultation && question.creatorId === userId);
    if (!canDelete) {
      return { success: false, status: 403, message: 'Forbidden.' };
    }

    await question.destroy();
    return { success: true, status: 200 };
  } catch (error) {
    logFailure('Delete civic question error:', error);
    return { success: false, status: 500, message: 'Error deleting civic question.' };
  }
};

const voteCivicQuestion = async (id, user, payload) => {
  try {
    const questionId = parsePositiveInteger(id);
    if (!questionId) {
      return { success: false, status: 400, message: 'Invalid civic question ID.' };
    }

    const choiceResult = normalizeEnum(payload.choice, CIVIC_QUESTION_CHOICES, 'Choice');
    if (choiceResult.error) {
      return { success: false, status: 400, message: choiceResult.error };
    }

    const question = await CivicQuestion.findByPk(questionId);
    if (!question) {
      return { success: false, status: 404, message: 'Civic question not found.' };
    }

    const plain = question.toJSON();

    const canView = await canViewQuestion(plain, user);
    if (!canView) {
      return { success: false, status: 403, message: 'Access denied.' };
    }

    const closed = votingError(question);
    if (closed) return { success: false, status: 400, message: closed };

    const failure = await sequelize.transaction(async transaction => {
      const current = await CivicQuestion.findByPk(questionId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!current) return { success: false, status: 404, message: 'Civic question not found.' };
      const error = votingError(current);
      if (error) return { success: false, status: 400, message: error };
      if (current.visibility !== question.visibility || audience.changesRules(question, current)) {
        return { success: false, status: 409, message: 'Η ερώτηση άλλαξε. Ανανέωσε τη σελίδα.' };
      }
      if (!await audience.canVote(current, user.id, transaction)) {
        return { success: false, status: 403, message: 'Έλεγξε την ιδιότητα και την περιοχή στις δηλώσεις σου.' };
      }
      await CivicQuestionVote.upsert({ civicQuestionId: questionId, userId: user.id, choice: choiceResult.value },
        { conflictFields: ['civicQuestionId', 'userId'], transaction });
      return null;
    });
    if (failure) return failure;

    const refreshed = await CivicQuestion.findByPk(question.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
      ],
    });

    return {
      success: true,
      status: 200,
      data: await visibleVoteData(refreshed.toJSON(), user),
    };
  } catch (error) {
    logFailure('Vote civic question error:', error);
    return { success: false, status: 500, message: 'Error processing civic question vote.' };
  }
};

const getCivicQuestionResults = async (id, user) => {
  try {
    const questionId = parsePositiveInteger(id);
    if (!questionId) {
      return { success: false, status: 400, message: 'Invalid civic question ID.' };
    }

    const question = await CivicQuestion.findByPk(questionId, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'username', 'avatar', 'avatarColor'] },
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'population', 'population_override'], required: false },
      ],
    });

    if (!question) {
      return { success: false, status: 404, message: 'Civic question not found.' };
    }

    const plain = question.toJSON();
    const allowed = await canViewQuestion(plain, user);
    if (!allowed) {
      return { success: false, status: 403, message: 'Access denied.' };
    }

    const canView = await canViewResults(plain, user);
    if (!canView) {
      return { success: false, status: 403, message: 'Results are not available yet.' };
    }

    return {
      success: true,
      status: 200,
      data: await attachVoteData(plain, user?.id || null),
    };
  } catch (error) {
    logFailure('Get civic question results error:', error);
    return { success: false, status: 500, message: 'Error fetching civic question results.' };
  }
};

module.exports = {
  SOURCE_TYPES,
  CIVIC_QUESTION_STATUSES,
  CIVIC_QUESTION_VISIBILITIES,
  CIVIC_QUESTION_VOTE_RESTRICTIONS,
  CIVIC_QUESTION_RESULTS_VISIBILITIES,
  CIVIC_QUESTION_CHOICES,
  canViewQuestion,
  listCivicQuestions,
  getCivicQuestionCategories,
  getFeaturedCivicQuestion,
  getCivicQuestionById,
  createCivicQuestion,
  updateCivicQuestion,
  deleteCivicQuestion,
  voteCivicQuestion,
  getCivicQuestionResults,
};
