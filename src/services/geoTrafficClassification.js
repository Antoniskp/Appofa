const { isIP } = require('node:net');
const { normalizeIp } = require('../utils/normalizeIp');

// A user agent identifies a claimed crawler, not a verified search-engine owner.
const CRAWLER_USER_AGENT_PATTERNS = [
  { key: 'google', label: 'Google', pattern: /(googlebot|adsbot-google|mediapartners-google|apis-google|google-inspectiontool|googleother)/i },
  { key: 'bing', label: 'Bing / Microsoft', pattern: /(bingbot|adidxbot|msnbot|bingpreview)/i },
  { key: 'yandex', label: 'Yandex', pattern: /(yandexbot|yandeximages|yandexmobilebot)/i },
  { key: 'facebook', label: 'Meta / Facebook', pattern: /(facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher)/i },
  { key: 'twitter', label: 'X / Twitter', pattern: /(twitterbot)/i },
  { key: 'linkedin', label: 'LinkedIn', pattern: /(linkedinbot)/i },
  { key: 'slack', label: 'Slack', pattern: /(slackbot|slack-imgproxy)/i },
  { key: 'discord', label: 'Discord', pattern: /(discordbot)/i },
  { key: 'ahrefs', label: 'Ahrefs', pattern: /(ahrefsbot)/i },
  { key: 'semrush', label: 'Semrush', pattern: /(semrushbot)/i },
  { key: 'generic', label: 'Other crawlers', pattern: /(bot|crawl|headlesschrome|lighthouse|phantomjs|spider|scraper|preview|fetcher|indexer|monitoring|uptime)/i },
];

function classifyUserAgent(userAgent) {
  const category = CRAWLER_USER_AGENT_PATTERNS.find(({ key }) => userAgent === 'crawler:' + key);
  const match = category || CRAWLER_USER_AGENT_PATTERNS.find(({ pattern }) => pattern.test(String(userAgent || '')));
  return match
    ? { trafficType: 'crawler', crawlerKey: match.key, crawlerLabel: match.label }
    : { trafficType: 'human', crawlerKey: 'human', crawlerLabel: 'Human / unknown' };
}

function crawlerCategory(agent) {
  const { trafficType, crawlerKey } = classifyUserAgent(agent);
  return trafficType === 'crawler' ? 'crawler:' + crawlerKey : null;
}

function getNetwork(ipAddress) {
  const ip = normalizeIp(ipAddress);
  return ip && isIP(ip) === 4 ? ip.split('.').slice(0, 3).join('.') + '.0/24' : null;
}

// Observed on 26 Dec 2026: 78 anonymous IPs in this network with >=2,134
// views and overlapping paths. This is a reporting signal only, never a ban.
const DOCUMENTED_SUSPECT_NETWORKS = new Set(['222.141.5.0/24']);

function discoverSuspectNetworks(rows) {
  const networks = new Map();
  for (const row of rows) {
    if (row.userId || row.isAuthenticated || classifyUserAgent(row.userAgent).trafficType !== 'human') continue;
    const prefix = getNetwork(row.ipAddress);
    if (!prefix) continue;
    const ip = normalizeIp(row.ipAddress);
    const network = networks.get(prefix) || new Map();
    const paths = network.get(ip) || new Set();
    if (typeof row.path === 'string') paths.add(row.path.split('?')[0]);
    network.set(ip, paths);
    networks.set(prefix, network);
  }

  const result = new Set(DOCUMENTED_SUSPECT_NETWORKS);
  // Conservative, explainable signal: >=12 anonymous addresses in one /24,
  // each with >=5 distinct paths, and >=3 paths common to at least 75% of them.
  // Never claim a match proves automation; shared networks can still overlap.
  for (const [prefix, addresses] of networks) {
    const active = [...addresses.values()].filter(paths => paths.size >= 5);
    if (active.length < 12) continue;
    const shared = new Map();
    for (const paths of active) {
      for (const path of paths) shared.set(path, (shared.get(path) || 0) + 1);
    }
    const common = [...shared.values()].filter(count => count >= Math.ceil(active.length * 0.75));
    if (common.length >= 3) result.add(prefix);
  }
  return result;
}

function classifyTraffic(row, suspectNetworks = DOCUMENTED_SUSPECT_NETWORKS) {
  const ua = classifyUserAgent(row.userAgent);
  if (ua.trafficType === 'crawler' || row.userId || row.isAuthenticated) return ua;
  const prefix = getNetwork(row.ipAddress);
  if (prefix && suspectNetworks.has(prefix)) {
    return {
      trafficType: 'suspected',
      crawlerKey: 'suspected:' + prefix,
      crawlerLabel: 'Suspected automation (' + prefix + ')',
    };
  }
  return ua;
}

module.exports = { crawlerCategory, classifyUserAgent, classifyTraffic, discoverSuspectNetworks, getNetwork };
