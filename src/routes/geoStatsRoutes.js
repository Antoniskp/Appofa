const { getSignInStats } = require('../services/signInStats');
const { classifyTraffic, discoverSuspectNetworks } = require('../services/geoTrafficClassification');
const { browserKeyFor, getProductAnalytics } = require('../services/productAnalytics');
const express = require('express');
const crypto = require('crypto');
const { resolveSession } = require('../services/sessionService');
const { fn, col, literal, Op, QueryTypes } = require('sequelize');
const { normalizeIp } = require('../utils/normalizeIp');
const { getCookie } = require('../utils/cookies');
const {
  sequelize,
  GeoVisit,
  ProductVisit,
  User,
  CountryFunding,
  Location,
} = require('../models');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/checkRole');
const { apiLimiter } = require('../middleware/rateLimiter');
const csrfProtection = require('../middleware/csrfProtection');

const router = express.Router();

// Pseudo-codes that indicate unknown or non-country origin (Cloudflare, Tor, etc.)
const INVALID_COUNTRY_CODES = new Set(['XX', 'T1']);
const ISO2_RE = /^[A-Z]{2}$/;

const normalizeCountryCode = (value) => {
  if (!value) return null;
  const code = String(value).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  if (!code || !ISO2_RE.test(code) || INVALID_COUNTRY_CODES.has(code)) return null;
  return code;
};

const getCountryNameLocal = (code) => {
  if (!code || !ISO2_RE.test(code) || INVALID_COUNTRY_CODES.has(code)) return null;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || null;
  } catch {
    return null;
  }
};

const getFirstForwardedIp = (value) => {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] || null;
  return String(value).split(',')[0].trim() || null;
};

const getValidTrackingIp = (...candidates) => {
  for (const candidate of candidates) {
    const ip = normalizeIp(candidate);
    if (ip) return ip;
  }
  return null;
};

const getServerDetectedCountryCode = (req, ipAddress) => {
  const headerCandidates = [
    req.headers['cf-ipcountry'],
    req.headers['x-vercel-ip-country'],
    req.headers['x-country-code'],
    req.headers['x-detected-country'],
  ];

  for (const candidate of headerCandidates) {
    const normalized = normalizeCountryCode(candidate);
    if (normalized) return normalized;
  }

  if (!ipAddress) return null;

  try {
    // Optional dependency. Server-side fallback only; never trust body country for tracking.
    const geoip = require('geoip-lite');
    const geo = geoip.lookup(ipAddress);
    return normalizeCountryCode(geo?.country);
  } catch {
    return null;
  }
};

const bumpGroup = (map, key, defaults, row) => {
  const existing = map.get(key) || {
    ...defaults,
    visits: 0,
    authenticated: 0,
    firstSeen: null,
    lastSeen: null,
  };
  const createdAt = row.createdAt ? new Date(row.createdAt) : null;
  existing.visits += 1;
  if (row.isAuthenticated) existing.authenticated += 1;
  if (createdAt && (!existing.firstSeen || createdAt < new Date(existing.firstSeen))) {
    existing.firstSeen = createdAt.toISOString();
  }
  if (createdAt && (!existing.lastSeen || createdAt > new Date(existing.lastSeen))) {
    existing.lastSeen = createdAt.toISOString();
  }
  map.set(key, existing);
};

router.post('/track', apiLimiter, async (req, res, next) => {
  try {
    const { path: visitPath, locale } = req.body;
    if (!visitPath || typeof visitPath !== 'string') {
      return res.status(400).json({ success: false, message: 'path is required.' });
    }

    // Resolve IP from trusted server-side sources only — never from client-supplied body.
    const ipAddress = getValidTrackingIp(
      req.headers['cf-connecting-ip'],
      req.headers['x-real-ip'],
      getFirstForwardedIp(req.headers['x-forwarded-for']),
      req.ip
    );

    // Identify the authenticated user from the verified HttpOnly cookie sent by the browser.
    // Fall back to body token (analytics hints from non-browser callers) but always verify it.
    const cookieToken = getCookie(req, 'auth_token');
    const bodyToken = typeof req.body.token === 'string' ? req.body.token : null;
    const effectiveToken = cookieToken || bodyToken;
    const session = effectiveToken
      ? await resolveSession({ headers: { authorization: 'Bearer ' + effectiveToken } })
      : await resolveSession(req);
    const userId = session?.id || null;
    const isAuthenticated = Boolean(userId);

    const validCode = getServerDetectedCountryCode(req, ipAddress);
    const sessionHash = ipAddress
      ? crypto.createHash('sha256').update(String(ipAddress)).digest('hex')
      : null;
    await GeoVisit.create({
      countryCode: validCode,
      countryName: getCountryNameLocal(validCode),
      isAuthenticated,
      isDiaspora: null,
      userId,
      sessionHash,
      ipAddress,
      // Discard query strings and private detail paths (including poll IDs and reset links).
      path: visitPath.split(/[?#]/, 1)[0].replace(/^\/(polls|persons|users|profile|messages|reset-password|verify-email|invitations|political|admin|auth)\/.*$/i, '/$1').slice(0, 500),
      locale: locale ? String(locale).slice(0, 10) : null,
      userAgent: req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
    });
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// Separate optional product analytics. A browser-generated random ID is
// accepted only on an explicit first-party analytics opt-in; identity comes
// from the verified server session, never a request body account identifier.
// Do not persist IPs, UA strings, paths or referrers in this table.
router.post('/product-track', apiLimiter, async (req, res, next) => {
  try {
    const browserKey = browserKeyFor(req.body?.visitorId);
    if (req.body?.analyticsConsent !== true || !browserKey) {
      return res.status(400).json({ success: false, message: 'Valid analytics opt-in and visitor ID required.' });
    }
    const session = await resolveSession(req);
    const userId = session?.id || null;
    const ipAddress = getValidTrackingIp(
      req.headers['cf-connecting-ip'], req.headers['x-real-ip'],
      getFirstForwardedIp(req.headers['x-forwarded-for']), req.ip
    );
    const classification = classifyTraffic({ ipAddress, userId, userAgent: req.headers['user-agent'] });
    if (classification.trafficType !== 'human' || !req.headers['user-agent']) {
      return res.json({ success: true, recorded: false });
    }
    await ProductVisit.create({ browserKey, userId });
    return res.json({ success: true, recorded: true });
  } catch (err) {
    return next(err);
  }
});

// The high-entropy original browser ID authorizes deletion of that browser's
// optional records only, including for anonymous visitors. The stored digest
// cannot be used as a deletion credential.
router.post('/product-revoke', apiLimiter, async (req, res, next) => {
  try {
    const browserKey = browserKeyFor(req.body?.visitorId);
    if (!browserKey) return res.status(400).json({ success: false, message: 'Valid visitor ID required.' });
    await ProductVisit.destroy({ where: { browserKey } });
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

const VALID_PERIODS = new Set(['7d', '30d', 'all']);
const VALID_STATUSES = new Set(['locked', 'funding', 'unlocked']);

const getDateFilterForPeriod = (period) => {
  if (period === 'all') return null;
  const days = period === '30d' ? 30 : 7;
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - days);
  return { [Op.gte]: fromDate };
};

const toInt = (value) => Number.parseInt(value, 10) || 0;
const toNumber = (value) => Number.parseFloat(value || 0);

const parsePositiveDecimal = (value, fieldName) => {
  if (value == null || value === '') return { value: null };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { error: `${fieldName} must be a positive number.` };
  }
  return { value: parsed };
};

const parseNonNegativeDecimal = (value, fieldName) => {
  if (value == null || value === '') return { value: null };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { error: `${fieldName} must be a non-negative number.` };
  }
  return { value: parsed };
};

const parseNonNegativeInteger = (value, fieldName) => {
  if (value == null || value === '') return { value: null };
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return { error: `${fieldName} must be a non-negative integer.` };
  }
  return { value: parsed };
};

// Public: get country funding status for a location
router.get('/country-funding/:locationId/public', apiLimiter, async (req, res, next) => {
  try {
    const locationId = Number.parseInt(req.params.locationId, 10);
    if (Number.isNaN(locationId)) {
      return res.status(400).json({ success: false, message: 'Invalid locationId.' });
    }
    const record = await CountryFunding.findOne({
      where: { locationId },
      include: [{ model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'slug', 'code'] }],
    });
    return res.json({ success: true, data: record || null });
  } catch (err) {
    return next(err);
  }
});

router.get('/visits', apiLimiter, authMiddleware, checkRole('admin'), async (req, res, next) => {
  try {
    const period = VALID_PERIODS.has(req.query.period) ? req.query.period : '7d';
    const where = {};
    if (req.query.hideMine === 'true') {
      where[Op.or] = [{ userId: null }, { userId: { [Op.ne]: req.user.id } }];
    }

    const dateFilter = getDateFilterForPeriod(period);
    if (dateFilter) {
      where.createdAt = dateFilter;
    }

    if (req.query.countryCode) {
      where.countryCode = String(req.query.countryCode).trim().toUpperCase();
    }

    const [allVisitRows, signInStats, productAnalytics] = await Promise.all([
      GeoVisit.findAll({
        attributes: ['id', 'userId', 'ipAddress', 'path', 'countryCode', 'countryName', 'createdAt', 'isAuthenticated', 'isDiaspora', 'userAgent'],
        include: [{ model: User, as: 'user', attributes: ['username'], required: false }],
        where,
        order: [['createdAt', 'DESC'], ['id', 'DESC']],
      }),
      getSignInStats(dateFilter).catch(() => null),
      getProductAnalytics({ period, hideUserId: req.query.hideMine === 'true' ? req.user.id : null })
        .catch(() => ({ unavailable: true, reason: 'not-available' })),
    ]);

    const countries = new Map();
    const paths = new Map();
    const recentVisitRows = [];
    let totalVisits = 0;
    const loginViews = { human: 0, crawler: 0, suspected: 0 };
    const trafficTypeCounts = { human: 0, crawler: 0, suspected: 0 };
    const crawlerGroupMap = new Map();
    const ipGroupMap = new Map();
    const activityGroups = new Map();

    const suspectNetworks = discoverSuspectNetworks(allVisitRows);
    allVisitRows.forEach((row) => {
      const classification = classifyTraffic(row, suspectNetworks);
      trafficTypeCounts[classification.trafficType] += 1;
      if (row.path === '/login') loginViews[classification.trafficType] += 1;
      if (['human', 'crawler', 'suspected'].includes(req.query.trafficType) && req.query.trafficType !== classification.trafficType) return;

      totalVisits += 1;
      if (recentVisitRows.length < 100) recentVisitRows.push(row);
      const country = countries.get(row.countryCode) || {
        countryCode: row.countryCode, countryName: row.countryName, visits: 0, authenticated: 0, diaspora: 0,
      };
      country.visits += 1;
      if (row.isAuthenticated) country.authenticated += 1;
      if (row.isDiaspora) country.diaspora += 1;
      countries.set(row.countryCode, country);
      if (row.path) paths.set(row.path, (paths.get(row.path) || 0) + 1);

      let key = `visit:${row.id}`;
      if (row.userId) key = `account:${row.userId}`;
      else if (!row.isAuthenticated && row.ipAddress) key = `ip:${classification.trafficType}:${row.ipAddress}`;
      let group = activityGroups.get(key);
      if (!group) {
        group = { key, viewCount: 0 };
        activityGroups.set(key, group);
      }
      group.viewCount += 1;
      // Keep the latest visit for visible groups. Fetch individual pages on expansion.
      if ((group.viewCount === 1 && activityGroups.size <= 100) || key === req.query.expanded) {
        const visit = { ...classification, path: row.path, createdAt: row.createdAt,
          ipAddress: row.ipAddress, countryCode: row.countryCode, countryName: row.countryName,
          username: row.user?.username, isAuthenticated: row.isAuthenticated, userId: row.userId };
        if (group.viewCount === 1) group.latest = visit;
        if (key === req.query.expanded) {
          const offset = Math.max(0, Number(req.query.detailPage) || 0) * 50;
          if (group.viewCount > offset && group.viewCount <= offset + 50) {
            (group.details ||= []).push(visit);
          }
        }
      }

      bumpGroup(
        crawlerGroupMap,
        classification.crawlerKey,
        {
          key: classification.crawlerKey,
          label: classification.crawlerLabel,
          trafficType: classification.trafficType,
        },
        row
      );

      const ipKey = row.ipAddress || 'no-ip';
      bumpGroup(
        ipGroupMap,
        ipKey,
        {
          ipAddress: row.ipAddress || null,
          countryCode: row.countryCode || null,
          countryName: row.countryName || null,
          trafficType: classification.trafficType,
          crawlerKey: classification.crawlerKey,
          crawlerLabel: classification.crawlerLabel,
          samplePath: row.path || null,
        },
        row
      );
    });

    const crawlerGroups = Array.from(crawlerGroupMap.values())
      .sort((a, b) => b.visits - a.visits);
    const ipGroups = Array.from(ipGroupMap.values())
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 20);

    return res.json({
      success: true,
      data: {
        period,
        activityGroupCount: activityGroups.size,
        activityGroups: Array.from(activityGroups.values()).slice(0, 100).map(({ key, latest, viewCount, details }) =>
          ({ ...latest, key, viewCount, details })),
        totalVisits,
        byCountry: Array.from(countries.values()).sort((a, b) => b.visits - a.visits),
        topPaths: Array.from(paths, ([path, visits]) => ({ path, visits }))
          .sort((a, b) => b.visits - a.visits).slice(0, 10),
        signInStats,
        productAnalytics,
        loginViews,
        trafficSummary: {
          human: trafficTypeCounts.human,
          crawler: trafficTypeCounts.crawler,
          suspected: trafficTypeCounts.suspected,
        },
        crawlerGroups,
        ipGroups,
        recentVisits: recentVisitRows.map((row) => ({
          ...classifyTraffic(row, suspectNetworks),
          ipAddress: row.ipAddress || null,
          path: row.path || null,
          countryCode: row.countryCode || null,
          countryName: row.countryName || null,
          isAuthenticated: Boolean(row.isAuthenticated),
          userId: row.userId || null,
          username: row.user?.username || null,
          userAgent: row.userAgent || null,
          createdAt: row.createdAt,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/visits', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const days = Number(req.query.olderThanDays);
    if (!Number.isInteger(days) || days < 0) {
      return res.status(400).json({ success: false, message: 'olderThanDays must be a non-negative integer.' });
    }

    let deletedCount;
    if (days === 0) {
      deletedCount = await GeoVisit.destroy({ where: {}, truncate: false });
    } else {
      const cutoff = new Date(Date.now() - (days * 24 * 60 * 60 * 1000));
      deletedCount = await GeoVisit.destroy({
        where: {
          createdAt: {
            [Op.lt]: cutoff,
          },
        },
      });
    }

    const message = days === 0
      ? `Deleted all ${deletedCount} visit records.`
      : `Deleted ${deletedCount} visit records older than ${days} days.`;

    return res.json({ success: true, message });
  } catch (err) {
    return next(err);
  }
});

router.get('/countries', apiLimiter, authMiddleware, checkRole('admin'), async (req, res, next) => {
  try {
    const visitRows = await GeoVisit.findAll({
      attributes: [
        'countryCode',
        'countryName',
        [fn('COUNT', col('id')), 'totalVisits'],
      ],
      where: {
        countryCode: {
          [Op.not]: null,
          [Op.ne]: '',
        },
      },
      group: ['countryCode', 'countryName'],
      order: [[literal('"totalVisits"'), 'DESC']],
    });

    const countryCodes = visitRows
      .map((row) => row.countryCode)
      .filter(Boolean);

    const locations = countryCodes.length
      ? await Location.findAll({
        where: {
          type: 'country',
          code: { [Op.in]: countryCodes },
        },
        attributes: ['id', 'code'],
      })
      : [];

    const locationByCode = new Map(
      locations
        .map((location) => [String(location.code || '').toUpperCase(), location])
    );

    const locationIds = locations.map((location) => location.id);

    const fundings = locationIds.length
      ? await CountryFunding.findAll({
        where: { locationId: { [Op.in]: locationIds } },
        attributes: ['locationId', 'status', 'goalAmount', 'currentAmount'],
      })
      : [];
    const fundingByLocationId = new Map(
      fundings.map((funding) => [funding.locationId, funding])
    );

    const hasContentRows = locationIds.length
      ? await sequelize.query(
        `
          SELECT l.id AS "locationId",
                 CASE
                   WHEN EXISTS (
                     SELECT 1
                     FROM "LocationLinks" ll
                     WHERE ll.location_id = l.id
                       AND ll.entity_type IN ('article', 'poll')
                   )
                   OR EXISTS (
                     SELECT 1
                     FROM "Suggestions" s
                     WHERE s."locationId" = l.id
                   )
                   THEN 1
                   ELSE 0
                 END AS "hasContent"
          FROM "Locations" l
          WHERE l.id IN (:locationIds)
        `,
        {
          replacements: { locationIds },
          type: QueryTypes.SELECT,
        }
      )
      : [];

    const hasContentByLocationId = new Map(
      hasContentRows.map((row) => [row.locationId, Boolean(row.hasContent)])
    );

    return res.json({
      success: true,
      data: visitRows.map((row) => {
        const normalizedCode = String(row.countryCode || '').toUpperCase();
        const location = locationByCode.get(normalizedCode);
        const funding = location ? fundingByLocationId.get(location.id) : null;
        return {
          countryCode: row.countryCode,
          countryName: row.countryName,
          totalVisits: toInt(row.get('totalVisits')),
          locationId: location?.id || null,
          hasContent: location ? Boolean(hasContentByLocationId.get(location.id)) : false,
          funding: funding
            ? {
              status: funding.status,
              goalAmount: toNumber(funding.goalAmount),
              currentAmount: toNumber(funding.currentAmount),
            }
            : null,
        };
      }),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/country-funding', apiLimiter, authMiddleware, checkRole('admin'), async (req, res, next) => {
  try {
    const records = await CountryFunding.findAll({
      include: [{
        model: Location,
        as: 'location',
        attributes: ['id', 'name', 'code', 'slug', 'type'],
      }],
      order: [['createdAt', 'DESC']],
    });

    return res.json({ success: true, data: records });
  } catch (err) {
    return next(err);
  }
});

router.post('/country-funding', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const { locationId, goalAmount, donationUrl, notes } = req.body;

    if (!locationId || Number.isNaN(Number(locationId))) {
      return res.status(400).json({ success: false, message: 'locationId is required.' });
    }

    const location = await Location.findOne({
      where: { id: Number(locationId), type: 'country' },
    });
    if (!location) {
      return res.status(400).json({ success: false, message: 'locationId must reference a valid country location.' });
    }

    const existing = await CountryFunding.findOne({ where: { locationId: location.id } });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Country funding already exists for this location.' });
    }

    const parsedGoalAmount = parsePositiveDecimal(goalAmount, 'goalAmount');
    if (parsedGoalAmount.error) {
      return res.status(400).json({ success: false, message: parsedGoalAmount.error });
    }

    const created = await CountryFunding.create({
      locationId: location.id,
      ...(parsedGoalAmount.value != null ? { goalAmount: parsedGoalAmount.value } : {}),
      donationUrl: donationUrl || null,
      notes: notes || null,
    });

    return res.status(201).json({ success: true, data: created });
  } catch (err) {
    return next(err);
  }
});

router.put('/country-funding/:id', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const record = await CountryFunding.findByPk(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Country funding record not found.' });
    }

    const { goalAmount, currentAmount, donorCount, status, donationUrl, notes } = req.body;

    if (status != null && !VALID_STATUSES.has(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }

    const parsedGoalAmount = parsePositiveDecimal(goalAmount, 'goalAmount');
    if (parsedGoalAmount.error) {
      return res.status(400).json({ success: false, message: parsedGoalAmount.error });
    }

    const parsedCurrentAmount = parseNonNegativeDecimal(currentAmount, 'currentAmount');
    if (parsedCurrentAmount.error) {
      return res.status(400).json({ success: false, message: parsedCurrentAmount.error });
    }

    const parsedDonorCount = parseNonNegativeInteger(donorCount, 'donorCount');
    if (parsedDonorCount.error) {
      return res.status(400).json({ success: false, message: parsedDonorCount.error });
    }

    if (parsedGoalAmount.value != null) record.goalAmount = parsedGoalAmount.value;
    if (parsedCurrentAmount.value != null) record.currentAmount = parsedCurrentAmount.value;
    if (parsedDonorCount.value != null) record.donorCount = parsedDonorCount.value;
    if (donationUrl !== undefined) record.donationUrl = donationUrl || null;
    if (notes !== undefined) record.notes = notes || null;

    if (status != null) {
      record.status = status;
      if (status === 'unlocked' && !record.unlockedAt) {
        record.unlockedAt = new Date();
        record.unlockedByUserId = req.user.id;
      }
    }

    await record.save();
    return res.json({ success: true, data: record });
  } catch (err) {
    return next(err);
  }
});

router.delete('/country-funding/:id', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const record = await CountryFunding.findByPk(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Country funding record not found.' });
    }

    await record.destroy();
    return res.json({ success: true, message: 'Country funding record deleted.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
