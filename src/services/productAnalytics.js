const crypto = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const sequelize = require('../config/database');
const ProductVisit = require('../models/ProductVisit');
const User = require('../models/User');

const DAY = 24 * 60 * 60 * 1000;
const SESSION_GAP = 30 * 60 * 1000;
const RETENTION_DAYS = 120;
const COHORT_DAYS = 90;
const FUNNEL_DAYS = 30;
const MAX_PRODUCT_ROWS = 250000;
const OFFSETS = [1, 7, 30];
const VISITOR_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function browserKeyFor(value) {
  if (typeof value !== 'string' || !VISITOR_ID_RE.test(value)) return null;
  return crypto.createHash('sha256').update(value.toLowerCase(), 'utf8').digest('hex');
}

const dateMs = value => new Date(value).getTime();
const utcDay = value => Math.floor(value / DAY);
const daysForPeriod = period => period === '7d' ? 7 : period === '30d' ? 30 : RETENTION_DAYS;

function retention(groups, today) {
  const cutoff = today - COHORT_DAYS;
  const daySets = [...groups.values()].map(events => new Set(events.map(utcDay)));
  return OFFSETS.map(days => {
    let eligible = 0;
    let returned = 0;
    for (const seenDays of daySets) {
      const first = Math.min(...seenDays);
      // Do not count first observations outside the cohort window, or today's
      // incomplete target day. Each denominator is independently matured.
      if (first < cutoff || first + days >= today) continue;
      eligible++;
      if (seenDays.has(first + days)) returned++;
    }
    return { days, eligible, returned, rate: eligible ? Math.round((returned / eligible) * 1000) / 10 : null };
  });
}

function activity(groups, from) {
  let active = 0;
  let firstObserved = 0;
  let returning = 0;
  let sessions = 0;
  let records = 0;
  for (const events of groups.values()) {
    if (!events.some(at => at >= from)) continue;
    active++;
    if (events[0] >= from) firstObserved++;
    else returning++;
    let previous = -Infinity;
    for (const at of events) {
      if (at >= from) {
        records++;
        if (at - previous >= SESSION_GAP) sessions++;
      }
      previous = at;
    }
  }
  return { active, firstObserved, returning, sessions, records };
}

// Cohorts use browser IDs generated AFTER opt-in and verified user IDs only;
// never derive anonymous identity from an IP address, UA, vote choice or path.
function buildProductMetrics({ visits, users, votes, now = Date.now(), period = '7d', hideUserId = null, registeredAccounts = 0 }) {
  const end = Number(now);
  const from = end - daysForPeriod(period) * DAY;
  const today = utcDay(end);
  const userMap = new Map(users.map(user => [String(user.id), dateMs(user.createdAt)]));
  const voteMap = new Map(votes.map(row => [String(row.userId), {
    first: dateMs(row.firstVoteAt), last: dateMs(row.lastVoteAt),
  }]));
  const hidden = hideUserId == null ? new Set() : new Set(visits
    .filter(row => row.userId != null && String(row.userId) === String(hideUserId))
    .map(row => row.browserKey));
  const ordered = visits
    .filter(row => row.browserKey && !hidden.has(row.browserKey)
      && Number.isFinite(dateMs(row.createdAt)) && dateMs(row.createdAt) <= end)
    .map(row => ({ browserKey: row.browserKey, userId: row.userId == null ? null : String(row.userId), at: dateMs(row.createdAt) }))
    .sort((a, b) => a.at - b.at);
  const browserGroups = new Map();
  const accountGroups = new Map();
  const browsers = new Map();
  for (const { browserKey, userId, at } of ordered) {
    if (!browserGroups.has(browserKey)) {
      browserGroups.set(browserKey, []);
      browsers.set(browserKey, { firstAt: at, startedAnonymous: !userId, links: new Map() });
    }
    browserGroups.get(browserKey).push(at);
    if (userId) {
      const links = browsers.get(browserKey).links;
      if (!links.has(userId)) links.set(userId, at);
      if (!accountGroups.has(userId)) accountGroups.set(userId, []);
      accountGroups.get(userId).push(at);
    }
  }

  // Funnel denominator: first-observed, initially anonymous browsers from
  // the latest 90 UTC days with a complete 30-day observation window.
  // A new account must truly have been created after the anonymous event and
  // be observed authenticated on the SAME browser within the window.
  let eligibleBrowsers = 0;
  let ambiguousBrowsers = 0;
  const candidates = new Map();
  for (const browser of browsers.values()) {
    const { firstAt, startedAnonymous, links } = browser;
    const deadline = firstAt + FUNNEL_DAYS * DAY;
    if (!startedAnonymous || utcDay(firstAt) < today - COHORT_DAYS || deadline > end) continue;
    eligibleBrowsers++;
    // Shared browsers: no reliable one-account attribution.
    if (links.size !== 1) {
      if (links.size > 1) ambiguousBrowsers++;
      continue;
    }
    const [userId, linkedAt] = [...links][0];
    const registeredAt = userMap.get(userId);
    if (!Number.isFinite(registeredAt) || registeredAt < firstAt ||
        registeredAt > linkedAt || linkedAt > deadline) continue;
    const prior = candidates.get(userId);
    // One account gets at most one conversion, even if it is seen on several
    // browsers. Prefer earliest authenticated observation.
    if (!prior || linkedAt < prior.linkedAt) candidates.set(userId, { linkedAt, registeredAt, deadline });
  }
  let firstVoters = 0;
  for (const [userId, converted] of candidates) {
    const at = voteMap.get(userId)?.first;
    if (at >= converted.registeredAt && at <= converted.deadline) firstVoters++;
  }

  let firstTimeVoters = 0;
  let returningVoters = 0;
  for (const [id, vote] of voteMap) {
    if (hideUserId != null && id === String(hideUserId)) continue;
    if (vote.first >= from && vote.first <= end) firstTimeVoters++;
    else if (vote.first < from && vote.last >= from && vote.last <= end) returningVoters++;
  }

  return {
    periodDays: daysForPeriod(period),
    cohortDays: COHORT_DAYS,
    dataRetentionDays: RETENTION_DAYS,
    coverage: {
      firstObservedAt: ordered.length ? new Date(ordered[0].at).toISOString() : null,
      measuredPageEvents: ordered.filter(row => row.at >= from).length,
    },
    browsers: activity(browserGroups, from),
    accounts: activity(accountGroups, from),
    browserRetention: retention(browserGroups, today),
    accountRetention: retention(accountGroups, today),
    funnel: {
      windowDays: FUNNEL_DAYS,
      eligibleBrowsers,
      ambiguousBrowsers,
      registered: candidates.size,
      firstVoters,
    },
    participation: {
      registeredAccounts,
      firstTimeVoters,
      returningVoters,
    },
  };
}

// Read accepted, currently stored, account-linked votes; never inspect vote
// choices, targets or voter demographics. Count only events since the first
// retained opt-in visit associated with the account.
const VOTE_TABLES = [
  ['PollVotes', 'userId'],
  ['CivicQuestionVotes', 'userId'],
  ['SuggestionVotes', 'userId'],
  ['ProjectVotes', 'userId'],
  ['PositionVotes', 'userId'],
  ['DreamTeamVotes', 'userId'],
  ['LocationElectionVotes', 'voterId'],
  ['PersonVotes', 'voterId'],
  ['LegalLibraryVotes', 'userId'],
];
async function getAccountVotes(now, hideUserId) {
  const sql = VOTE_TABLES.map(([table, col]) =>
    'SELECT "' + col + '" AS "userId", "createdAt" AS "voteAt" FROM "' + table + '"'
  ).join(' UNION ALL ');
  return sequelize.query(
    'SELECT p."userId", MIN(p."voteAt") AS "firstVoteAt", MAX(p."voteAt") AS "lastVoteAt" FROM (' + sql +
    ') AS p JOIN (SELECT "userId", MIN("createdAt") AS "since" FROM "ProductVisits" ' +
    'WHERE "createdAt" BETWEEN :start AND :end AND "userId" IS NOT NULL GROUP BY "userId") AS opted ' +
    'ON opted."userId" = p."userId" WHERE p."voteAt" BETWEEN opted."since" AND :end' +
    (hideUserId == null ? '' : ' AND p."userId" <> :hideUserId') + ' GROUP BY p."userId"',
    { type: QueryTypes.SELECT, replacements: { start: new Date(now - RETENTION_DAYS * DAY), end: new Date(now), hideUserId } }
  );
}

async function getProductAnalytics({ period = '7d', hideUserId = null, now = Date.now() } = {}) {
  const from = now - daysForPeriod(period) * DAY;
  const windows = { [Op.gte]: new Date(now - RETENTION_DAYS * DAY), [Op.lte]: new Date(now) };
  const visits = await ProductVisit.findAll({
    raw: true,
    attributes: ['browserKey', 'userId', 'createdAt'],
    where: { createdAt: windows },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    limit: MAX_PRODUCT_ROWS + 1,
  });
  // Never show a misleading partial cohort. At much larger usage, switch
  // this aggregation to durable database rollups before lifting the cap.
  if (visits.length > MAX_PRODUCT_ROWS) return { unavailable: true, reason: 'volume-limit' };
  const ids = [...new Set(visits.filter(row => row.userId != null).map(row => row.userId))];
  const users = [];
  for (let i = 0; i < ids.length; i += 500) {
    users.push(...await User.findAll({
      raw: true,
      attributes: ['id', 'createdAt'],
      where: { id: { [Op.in]: ids.slice(i, i + 500) } },
    }));
  }
  const votes = ids.length ? await getAccountVotes(now, hideUserId) : [];
  const registeredAccounts = users.filter(user => {
    const created = new Date(user.createdAt).getTime();
    return created >= from && created <= now && String(user.id) !== String(hideUserId);
  }).length;
  return buildProductMetrics({ visits, users, votes, now, period, hideUserId, registeredAccounts });
}

function startProductAnalyticsCleanup() {
  const purge = () => ProductVisit.destroy({ where: { createdAt: { [Op.lt]: new Date(Date.now() - RETENTION_DAYS * DAY) } } })
    .catch(() => console.error('Failed to remove expired product analytics records.'));
  void purge();
  setInterval(purge, DAY).unref();
}

module.exports = {
  browserKeyFor,
  buildProductMetrics,
  getProductAnalytics,
  startProductAnalyticsCleanup,
  RETENTION_DAYS,
};
