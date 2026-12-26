const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { resolveSession } = require('../services/sessionService');
const ipAccessService = require('../services/ipAccessService');
const { normalizeIp } = require('../utils/normalizeIp');
const { verifyInternalIpAccess } = require('../utils/internalIpAccessToken');

const API_LIMIT_ANONYMOUS = 200;
const API_LIMIT_AUTHENTICATED = 1000;
const BROWSING_LIMIT_ANONYMOUS = 1200;
const BROWSING_LIMIT_AUTHENTICATED = 3600;
const isReadRequest = req => ['GET', 'HEAD'].includes(req.method);
const apiBucket = req => {
  // Keep session recovery available even when a browsing quota is exhausted.
  const path = (req.originalUrl || '').split('?')[0];
  if (['/api/auth/profile', '/api/auth/csrf', '/api/auth/oauth/config', '/api/auth/github', '/api/auth/github/callback', '/api/auth/google', '/api/auth/google/callback'].includes(path) && isReadRequest(req)) return 'session';
  return isReadRequest(req) ? 'browse' : 'write';
};
const hydrateRateLimitUser = async (req) => {
  const user = await resolveSession(req);
  if (user) req.user = user;
  else delete req.user;
  return user;
};

const skipForWhitelist = async (req) => {
  if (process.env.NODE_ENV === 'test') return true;
  const rules = await ipAccessService.getIpRulesCache();
  const clientIp = normalizeIp(req.ip) || req.ip;
  return rules.whitelist.has(clientIp);
};

/**
 * Returns true when a user should be exempt from rate limiting based on their
 * verification status or elevated platform role.
 * @param {object|undefined} user - The user object from req.user (populated by auth middleware).
 * @returns {boolean}
 */
const isUserExemptFromLimits = (user) =>
  !!user && (user.isVerified || ['admin', 'moderator', 'editor'].includes(user.role));

/**
 * Skip function for general-purpose limiters (apiLimiter, createLimiter, uploadLimiter).
 * Bypasses rate limiting for:
 *  - Test environment
 *  - Whitelisted IPs
 *  - Verified users and users with elevated roles (admin, moderator, editor)
 *
 * The limiter hydrates req.user from the auth cookie/header when route auth
 * middleware has not run yet, so user-based exemptions are route-order safe.
 * @param {import('express').Request} req
 * @returns {Promise<boolean>}
 */
const skipForVerifiedOrWhitelist = async (req) => {
  if (process.env.NODE_ENV === 'test') return true;
  // Skip for whitelisted IPs
  const rules = await ipAccessService.getIpRulesCache();
  const clientIp = normalizeIp(req.ip) || req.ip;
  if (rules.whitelist.has(clientIp)) return true;
  // Skip for verified users and admins/moderators/editors
  const user = await hydrateRateLimitUser(req);
  return isUserExemptFromLimits(user);
};

const apiLimitForRequest = async (req) => {
  const user = await hydrateRateLimitUser(req);
  if (apiBucket(req) === 'browse') return user ? BROWSING_LIMIT_AUTHENTICATED : BROWSING_LIMIT_ANONYMOUS;
  return user ? API_LIMIT_AUTHENTICATED : API_LIMIT_ANONYMOUS;
};

const keyForIp = (req) => {
  const clientIp = normalizeIp(req.ip) || req.ip;
  return `ip:${ipKeyGenerator(clientIp)}`;
};

const keyForUserOrIp = async (req) => {
  const user = await hydrateRateLimitUser(req);
  return `${apiBucket(req)}:${user?.id ? `user:${user.id}` : keyForIp(req)}`;
};

/**
 * Creates a structured 429 handler for rate limiters.
 * Returns `retryAfter` (seconds) and `resetTime` (epoch ms) alongside the error message.
 * @param {string} message - Human-readable error message
 * @returns {Function} express-rate-limit handler
 */
const makeRateLimitHandler = (message, code) => (req, res) => {
  const info = req.rateLimit;
  const resetTime =
    info?.resetTime instanceof Date
      ? info.resetTime.getTime()
      : Date.now() + (info?.windowMs ?? 60 * 60 * 1000);
  const retryAfter = Math.max(0, Math.ceil((resetTime - Date.now()) / 1000));
  return res.status(429).json({ success: false, message, retryAfter, resetTime, ...(code ? { code } : {}) });
};

// Browsing: 1200 guest / 3600 member requests per 15 minutes, in a separate bucket.
// Writes retain the existing 200 / 1000 budgets and operation-specific limits.
// Verified users, admins, moderators, and editors are exempt.
// The limiter hydrates req.user from the auth cookie/header so route middleware order
// does not decide whether authenticated traffic is treated as anonymous traffic.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: apiLimitForRequest,
  keyGenerator: keyForUserOrIp,
  skip: skipForVerifiedOrWhitelist,
  handler: (req, res) => makeRateLimitHandler(
    'A temporary request limit was reached. Please wait before trying again.',
    apiBucket(req) === 'browse' ? 'BROWSING_RATE_LIMITED' : 'API_RATE_LIMITED'
  )(req, res),
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

// Stricter rate limiter for login routes - 5 failed requests per 15 minutes
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 failed login requests per windowMs
  skip: skipForWhitelist,
  message: {
    success: false,
    message: 'Too many authentication attempts from this IP, please try again after 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful requests
});

// Registration can involve typing/retrying form details, so it gets a little more room
// while still slowing automated signup abuse.
const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip: skipForWhitelist,
  handler: makeRateLimitHandler(
    'Too many registration attempts from this IP, please try again later.'
  ),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

// Password reset request limiter - 5 requests per hour per IP.
// Uses a longer 1-hour window (vs the stricter auth limiter) so legitimate users
// who check their spam folder and retry don't get locked out within 15 minutes.
const passwordResetRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  skip: skipForWhitelist,
  handler: makeRateLimitHandler(
    'Too many password reset requests from this IP, please try again later.'
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Password reset attempt limiter - 10 attempts per 15 minutes
const passwordResetAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip: skipForWhitelist,
  handler: makeRateLimitHandler(
    'Too many password reset attempts from this IP, please try again later.'
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Email sign-in codes: each request sends an email, so keep the per-IP budget small.
// The service also limits codes per address (one a minute, five an hour).
const emailCodeRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  skip: skipForWhitelist,
  handler: makeRateLimitHandler(
    'Too many sign-in codes requested from this IP, please try again later.',
    'EMAIL_CODE_RATE_LIMITED'
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Code checks: each code allows only a few wrong guesses; this stops one IP
// cycling through many addresses.
const emailCodeVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skip: skipForWhitelist,
  handler: makeRateLimitHandler(
    'Too many sign-in attempts from this IP, please try again later.',
    'EMAIL_CODE_RATE_LIMITED'
  ),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

// Create operation rate limiter - 20 requests per 15 minutes.
// Verified users, admins, moderators, and editors are exempt.
// Auth middleware must run before this limiter for the exemption to take effect.
const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit each IP to 20 create operations per windowMs
  skip: skipForVerifiedOrWhitelist,
  message: {
    success: false,
    message: 'Too many create requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Upload rate limiter - 10 uploads per 15 minutes.
// Verified users, admins, moderators, and editors are exempt.
// Auth middleware must run before this limiter for the exemption to take effect.
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip: skipForVerifiedOrWhitelist,
  message: {
    success: false,
    message: 'Too many upload requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Vote rate limiter for anonymous users - 10 votes per hour.
// Skipped for authenticated users (req.user must be set before this middleware runs).
const anonVoteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  skip: (req) => !!req.user || process.env.NODE_ENV === 'test',
  handler: makeRateLimitHandler(
    'Too many votes. Create an account or sign in for higher limits.'
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Vote rate limiter for authenticated users - 50 votes per hour.
// Skipped for unauthenticated users (handled by anonVoteLimiter).
// Also skipped for verified users and admins/moderators/editors.
const authVoteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 50,
  skip: (req) => !req.user || isUserExemptFromLimits(req.user) || process.env.NODE_ENV === 'test',
  handler: makeRateLimitHandler(
    'Too many votes from this account, please try again later.'
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

const throttleBuckets = new Map();
const THROTTLE_WINDOW_MS = 60 * 1000;
let lastPrune = 0;

// The bucket is keyed by the rule, not each IP. Rotating addresses within a
// configured CIDR therefore does not reset the budget.
const enforceIpAccess = async (clientIp, res, next, countThrottle = true) => {
  const rules = await ipAccessService.getIpRulesCache();
  if (rules.whitelist.has(clientIp)) return next();
  if (rules.blacklist.has(clientIp)) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }

  if (!countThrottle) return next();

  const now = Date.now();
  if (now - lastPrune >= THROTTLE_WINDOW_MS) {
    for (const [key, bucket] of throttleBuckets) {
      if (bucket.resetTime <= now) throttleBuckets.delete(key);
    }
    lastPrune = now;
  }
  const matches = rules.throttle?.matching(clientIp, now) || [];
  const buckets = matches.map(rule => {
    const key = rule.ip + ':' + rule.expiry + ':' + rule.limit;
    let bucket = throttleBuckets.get(key);
    if (!bucket || bucket.resetTime <= now) {
      bucket = { count: 0, resetTime: now + THROTTLE_WINDOW_MS };
      throttleBuckets.set(key, bucket);
    }
    return { rule, bucket };
  });
  const denied = buckets.filter(({ rule, bucket }) => bucket.count >= rule.limit);
  if (denied.length > 0) {
    const resetTime = Math.max(...denied.map(({ bucket }) => bucket.resetTime));
    const retryAfter = Math.max(1, Math.ceil((resetTime - now) / 1000));
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
      success: false, message: 'Temporary network request limit reached. Please try again later.',
      code: 'NETWORK_RATE_LIMITED', retryAfter, resetTime,
    });
  }
  for (const { bucket } of buckets) bucket.count += 1;
  return next();
};

// Nginx always supplies X-Forwarded-For and X-Real-IP. The special internal
// Next.js check accepts only a direct loopback connection with neither header;
// a public client cannot specify its own source IP here (including via headers).
const isDirectLocalRequest = (req) => (
  ['127.0.0.1', '::1'].includes(normalizeIp(req.socket?.remoteAddress)) &&
  ['x-forwarded-for', 'x-real-ip', 'forwarded', 'cf-connecting-ip'].every(header => req.headers?.[header] === undefined)
);

const internalIpAccessCheck = async (req, res, next) => {
  try {
    if (!isDirectLocalRequest(req) || !verifyInternalIpAccess(req.body?.ip, req.headers?.['x-appofa-ip-access-token'])) return res.status(404).end();
    const ip = normalizeIp(req.body?.ip);
    if (!ip) return res.status(400).end();
    return await enforceIpAccess(ip, res, () => res.status(204).end());
  } catch (err) {
    return next(err);
  }
};

const ipBlockMiddleware = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'test') return next();

    // The deployment probe connects directly to the backend over loopback.
    if (req.method === 'GET' && req.path === '/api/health' && isDirectLocalRequest(req)) return next();

    // Express derives req.ip from trusted proxy configuration, not raw headers.
    const trustedInternalGeoLookup = req.method === 'GET' && req.path === '/api/geo/detect' &&
      ['127.0.0.1', '::1'].includes(normalizeIp(req.socket?.remoteAddress)) &&
      verifyInternalIpAccess(req.ip, req.headers?.['x-appofa-ip-access-token'], Date.now(), 'geo-detect');
    // Next already charged this navigation; do not charge its signed internal
    // country lookup again. All public /geo/detect requests are counted.
    return await enforceIpAccess(normalizeIp(req.ip), res, next, !trustedInternalGeoLookup);
  } catch (err) {
    return next(err);
  }
};


module.exports = {
  apiLimiter,
  authLimiter: loginLimiter,
  loginLimiter,
  registerLimiter,
  passwordResetRequestLimiter,
  passwordResetAttemptLimiter,
  emailCodeRequestLimiter,
  emailCodeVerifyLimiter,
  createLimiter,
  uploadLimiter,
  anonVoteLimiter,
  authVoteLimiter,
  makeRateLimitHandler,
  ipBlockMiddleware,
  internalIpAccessCheck,
};
