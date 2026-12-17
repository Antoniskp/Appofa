const countryAccessService = require('../services/countryAccessService');

const SKIP_PATH_PREFIXES = [
  '/api/health',
  '/api/geo/detect',
  '/api/geo/access-rules',
  '/_next',
  '/favicon',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
];

const normalizeCountryCode = (value) => {
  if (!value) return null;
  const code = String(value).trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') {
    return null;
  }
  return code;
};

const { normalizeIp } = require('../utils/normalizeIp');

const sanitizeRedirectPath = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^\/(?![\\/])/.test(trimmed) ? trimmed : null;
};

// Express resolves req.ip against the configured proxy trust boundary.
// Browser preferences and vendor-specific headers never authorize access.
const detectCountryCode = ip => {
  if (!ip) return null;
  try {
    return normalizeCountryCode(require('geoip-lite').lookup(ip)?.country);
  } catch {
    return null;
  }
};

const countryBlockMiddleware = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'test') return next();

    const requestPath = req.path || req.originalUrl || '';
    if (SKIP_PATH_PREFIXES.some((prefix) => requestPath.startsWith(prefix))) {
      return next();
    }

    const ip = normalizeIp(req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress);
    const countryCode = detectCountryCode(ip);
    const hasIp = Boolean(ip);
    const { blockedCountries, blockedCountriesRedirects, settings } = await countryAccessService.getCountryRulesCache();

    if (countryCode && blockedCountries.has(countryCode)) {
      const redirectPath = sanitizeRedirectPath(blockedCountriesRedirects?.get(countryCode));
      if (redirectPath) {
        return res.redirect(302, redirectPath);
      }
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    if (!countryCode) {
      const action = hasIp ? settings.unknownCountryAction : settings.noIpAction;
      const redirectPath = sanitizeRedirectPath(
        hasIp ? settings.unknownCountryRedirectPath : settings.noIpRedirectPath
      );
      if (action === 'block') {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (action === 'redirect' && redirectPath) {
        return res.redirect(302, redirectPath);
      }
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = countryBlockMiddleware;
