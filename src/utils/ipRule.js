const { normalizeIp } = require('./normalizeIp');

const v4Number = (ip) => ip.split('.').reduce((n, octet) => (n * 256 + Number(octet)) >>> 0, 0);
const formatV4 = (number) => [24, 16, 8, 0].map((shift) => (number >>> shift) & 255).join('.');

// Support narrow IPv4 networks only; existing exact IPv4/IPv6 rules are unchanged.
// Restrict network rules to /24…/32 to avoid an accidental mass block/rate limit.
const parseIpRule = (value) => {
  const raw = String(value || '').trim();
  if (!raw.includes('/')) {
    const ip = normalizeIp(raw);
    return ip ? { canonical: ip, prefix: null, matches: (candidate) => normalizeIp(candidate) === ip } : null;
  }
  const match = raw.match(/^((?:\d{1,3}\.){3}\d{1,3})\/(2[4-9]|3[0-2])$/);
  if (!match) return null;
  const ip = normalizeIp(match[1]);
  if (!ip) return null;
  const prefix = Number(match[2]);
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  const network = (v4Number(ip) & mask) >>> 0;
  return {
    canonical: formatV4(network) + '/' + prefix,
    prefix,
    matches(candidate) {
      const normalized = normalizeIp(candidate);
      return Boolean(normalized && !normalized.includes(':') && ((v4Number(normalized) & mask) >>> 0) === network);
    },
  };
};

const normalizeIpRule = (value) => parseIpRule(value)?.canonical || null;

module.exports = { parseIpRule, normalizeIpRule };
