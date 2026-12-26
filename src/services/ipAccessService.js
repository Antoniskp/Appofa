const { IpAccessRule, User } = require('../models');
const { parseIpRule, normalizeIpRule } = require('../utils/ipRule');
const { normalizeIp } = require('../utils/normalizeIp');

let cache = null;
let cacheExpiry = 0;
const CACHE_TTL = 60 * 1000;
const HOURS = 60 * 60 * 1000;

const invalid = (message) => Object.assign(new Error(message), { status: 400, statusCode: 400 });

const buildMatcher = (rows) => {
  // Maps exact rules for O(1) lookups; only narrow CIDRs need membership checks.
  const exact = new Map(), ranges = [];
  for (const row of rows) {
    const parsed = parseIpRule(row.ip);
    if (!parsed || (row.type === 'whitelist' && parsed.prefix != null)) continue;
    // A malformed/corrupt stored temporary rule must not become a permanent restriction.
    if ((parsed.prefix != null || row.rateLimitPerMinute != null) && row.expiresAt == null) continue;
    if (row.rateLimitPerMinute != null && (!Number.isInteger(row.rateLimitPerMinute) ||
        row.rateLimitPerMinute < 10 || row.rateLimitPerMinute > 600)) continue;
    const expiry = row.expiresAt == null ? Infinity : new Date(row.expiresAt).getTime();
    const item = { ip: parsed.canonical, limit: row.rateLimitPerMinute, expiry, matches: parsed.matches };
    if (parsed.prefix == null) exact.set(parsed.canonical, item);
    else ranges.push(item);
  }
  const matching = (candidate, now = Date.now()) => {
    const ip = normalizeIp(candidate);
    if (!ip) return [];
    const found = exact.get(ip);
    return [
      ...(found && found.expiry > now ? [found] : []),
      ...ranges.filter((item) => item.expiry > now && item.matches(ip)),
    ];
  };
  return { matching, has: (ip) => matching(ip).length > 0 };
};

async function getIpRulesCache() {
  if (cache && Date.now() < cacheExpiry) return cache;
  const rules = await IpAccessRule.findAll({ attributes: ['ip', 'type', 'expiresAt', 'rateLimitPerMinute'] });
  cache = {
    whitelist: buildMatcher(rules.filter((r) => r.type === 'whitelist')),
    blacklist: buildMatcher(rules.filter((r) => r.type === 'blacklist' && r.rateLimitPerMinute == null)),
    throttle: buildMatcher(rules.filter((r) => r.type === 'blacklist' && r.rateLimitPerMinute != null)),
  };
  cacheExpiry = Date.now() + CACHE_TTL;
  return cache;
}

function invalidateCache() {
  cache = null;
  cacheExpiry = 0;
}

async function listRules() {
  return IpAccessRule.findAll({
    include: [{ model: User, as: 'createdBy', attributes: ['id', 'username'] }],
    order: [['createdAt', 'DESC']],
  });
}

async function addRule(ip, type, reason, userId, options = {}) {
  const parsed = parseIpRule(ip);
  if (!parsed) throw invalid('Enter a valid IP address or a narrow IPv4 CIDR (/24 to /32).');
  if (!['whitelist', 'blacklist'].includes(type)) throw invalid('Invalid rule type.');
  if (type === 'whitelist' && parsed.prefix != null) {
    throw invalid('Whitelist individual IP addresses, not whole networks.');
  }
  const rateLimitPerMinute = options.rateLimitPerMinute ?? null;
  if (rateLimitPerMinute != null && (type !== 'blacklist' || !Number.isInteger(rateLimitPerMinute) ||
      rateLimitPerMinute < 10 || rateLimitPerMinute > 600)) {
    throw invalid('A rate limit must be a whole number between 10 and 600 requests per minute.');
  }
  // Existing individual permanent block/allow rules are backward compatible.
  // All network and throttling rules expire automatically (default seven days).
  const isTemporary = parsed.prefix != null || rateLimitPerMinute != null;
  const hours = options.durationHours ?? (isTemporary ? 168 : null);
  if (hours != null && (!Number.isInteger(hours) || hours < 1 || hours > 720)) {
    throw invalid('The rule duration must be between 1 hour and 30 days.');
  }
  const expiresAt = hours == null ? null : new Date(Date.now() + hours * HOURS);
  const rule = await IpAccessRule.create({
    ip: parsed.canonical, type, reason, createdByUserId: userId, expiresAt, rateLimitPerMinute,
  });
  invalidateCache();
  return rule;
}

async function removeRule(ip) {
  // Fall back to the exact raw value only for legacy non-canonical rows.
  const canonicalIp = normalizeIpRule(ip) || String(ip || '').trim();
  const deleted = await IpAccessRule.destroy({ where: { ip: canonicalIp } });
  invalidateCache();
  return deleted;
}

module.exports = { getIpRulesCache, invalidateCache, listRules, addRule, removeRule, buildMatcher };
