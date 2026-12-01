const { createHash, randomUUID } = require('crypto');
const { Op, UniqueConstraintError } = require('sequelize');
const {
  ProfileVoteShowcase, PollVote, Poll, PollOption, DreamTeamVote, GovernmentPosition, User, Organization,
} = require('../models');
const { PROFILE_VISIBILITY, canViewProfile } = require('../utils/profileVisibility');

const MAX_HIGHLIGHTS = 6;
const PAGE_SIZE = 8;
const ENTRY_KEY = /^(poll|dreamTeam|party):([1-9]\d{0,9})(?::[A-Za-z0-9_-]{43})?$/;
const REVISION = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const conflict = { status: 409, message: 'The highlights or a selected choice changed. Reload the highlights and try again.' };

function voteKey(kind, vote, choice) {
  // A new or edited choice requires a new publication decision, even if the vote row is reused.
  const revision = createHash('sha256')
    .update(JSON.stringify([vote.updatedAt, choice]))
    .digest('base64url');
  return `${kind}:${vote.id}:${revision}`;
}

const sources = {
  poll: {
    model: PollVote,
    where: (userId) => ({ userId, isAuthenticated: true, identityVisibility: 'public' }),
    attributes: ['id', 'updatedAt'],
    include: [
      { model: Poll, as: 'poll', attributes: ['id', 'title'], where: { visibility: 'public', purpose: null } },
      {
        model: PollOption, as: 'option', required: true,
        attributes: ['id', 'text', 'displayText', 'order', 'mediaAssetId', 'photoUrl', 'linkUrl'],
      },
    ],
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    format(vote) {
      const { id, title } = vote.poll;
      const { text, displayText, order } = vote.option;
      return {
        key: voteKey('poll', vote, [title, vote.option.toJSON()]), kind: 'poll', title,
        choice: text || displayText, optionNumber: order + 1, href: `/polls/${id}`,
      };
    },
  },
  dreamTeam: {
    model: DreamTeamVote,
    where: (userId) => ({ userId }),
    attributes: ['id', 'updatedAt', 'candidateUserId'],
    include: [
      { model: GovernmentPosition, as: 'position', attributes: ['title', 'countryCode'], where: { isActive: true } },
      {
        model: User, as: 'candidateUser', attributes: ['username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn'],
        where: { profileVisibility: PROFILE_VISIBILITY.PUBLIC, username: { [Op.ne]: '' } },
      },
    ],
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    format(vote) {
      const { title, countryCode } = vote.position;
      const { firstNameNative, lastNameNative, firstNameEn, lastNameEn, username } = vote.candidateUser;
      const choice = [firstNameNative, lastNameNative].filter(Boolean).join(' ')
        || [firstNameEn, lastNameEn].filter(Boolean).join(' ') || username;
      return {
        key: voteKey('dreamTeam', vote, [vote.candidateUserId, title, choice]),
        kind: 'dreamTeam', title, choice, href: `/dream-team/${encodeURIComponent(countryCode.toLowerCase())}`,
      };
    },
  },
  party: {
    model: Organization,
    where: () => ({ type: 'party', isPublic: true }),
    attributes: ['id', 'name', 'slug'],
    order: [['name', 'ASC'], ['id', 'ASC']],
    format(party) {
      return { key: `party:${party.id}`, kind: 'party', choice: party.name, href: `/organizations/${encodeURIComponent(party.slug)}` };
    },
  },
};

async function findEntries(userId, kind, options = {}) {
  const source = sources[kind];
  const { ids, page } = options;
  const rows = await source.model.findAll({
    where: { ...source.where(userId), ...(ids && { id: { [Op.in]: ids } }) },
    attributes: source.attributes,
    include: source.include,
    order: source.order,
    ...(page && { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
  });
  return rows.map(source.format);
}

async function resolveEntries(userId, keys) {
  const idsByKind = new Map();
  for (const key of keys) {
    const match = ENTRY_KEY.exec(key);
    if (!match || Number(match[2]) > 2147483647) continue;
    const [, kind, id] = match;
    if (!idsByKind.has(kind)) idsByKind.set(kind, []);
    idsByKind.get(kind).push(Number(id));
  }
  const results = await Promise.all([...idsByKind].map(([kind, ids]) => findEntries(userId, kind, { ids })));
  const byKey = new Map(results.flat().map((entry) => [entry.key, entry]));
  return keys.map((key) => byKey.get(key)).filter(Boolean);
}

async function getPublicEntries(profile, viewer) {
  if (!canViewProfile({
    profileVisibility: profile.profileVisibility,
    isAuthenticated: !!viewer,
    isOwner: viewer?.id === profile.id,
  })) return [];

  const showcase = await ProfileVoteShowcase.findByPk(profile.id, { attributes: ['entries'] });
  const entries = await resolveEntries(profile.id, showcase?.entries || []);
  return entries.map(({ key: _key, ...entry }) => entry);
}

async function getEditor(userId, kind, page) {
  if (kind === undefined) {
    const [showcase, user] = await Promise.all([
      ProfileVoteShowcase.findByPk(userId),
      User.findByPk(userId, { attributes: ['profileVisibility'] }),
    ]);
    const entries = await resolveEntries(userId, showcase?.entries || []);
    return { data: { entries, revision: showcase?.revision ?? null, maxEntries: MAX_HIGHLIGHTS, visibility: user?.profileVisibility } };
  }
  if (typeof kind !== 'string' || !Object.hasOwn(sources, kind)
    || !Number.isInteger(page) || page < 1 || page > 10000) {
    return { status: 400, message: 'Invalid highlights category or page.' };
  }
  const entries = await findEntries(userId, kind, { page });
  return { data: { entries: entries.slice(0, PAGE_SIZE), hasNextPage: entries.length > PAGE_SIZE } };
}

async function updateEntries(userId, keys, revision) {
  if (!Array.isArray(keys) || keys.length > MAX_HIGHLIGHTS || new Set(keys).size !== keys.length
    || keys.some((key) => typeof key !== 'string' || key.length > 64 || !ENTRY_KEY.test(key))) {
    return { status: 400, message: 'Choose up to six distinct highlights.' };
  }
  if (revision !== null && (typeof revision !== 'string' || !REVISION.test(revision))) {
    return { status: 400, message: 'Invalid highlights revision.' };
  }
  const entries = await resolveEntries(userId, keys);
  if (entries.length !== keys.length) return conflict;

  const nextRevision = randomUUID();
  const values = { revision: nextRevision, entries: keys };
  if (revision === null) {
    try {
      await ProfileVoteShowcase.create({ userId, ...values });
    } catch (error) {
      if (error instanceof UniqueConstraintError) return conflict;
      throw error;
    }
  } else {
    const [updated] = await ProfileVoteShowcase.update(values, { where: { userId, revision } });
    if (!updated) return conflict;
  }
  return { data: { entries, revision: nextRevision } };
}

module.exports = { getPublicEntries, getEditor, updateEntries };
