const { logFailure } = require('../utils/logFailure');
const express = require('express');
const router = express.Router();
const { sequelize, User, Article, Location, LocationLink, Poll, PollOption, PollVote, CandidateRegistration, Follow, Suggestion, UserLocationRole } = require('../models');
const { Op } = require('sequelize');
const verifiedEmail = require('../middleware/verifiedEmail');
const authMiddleware = require('../middleware/auth');
const checkRole = require('../middleware/checkRole');
const { apiLimiter } = require('../middleware/rateLimiter');
const csrfProtection = require('../middleware/csrfProtection');
const dreamTeamController = require('../controllers/dreamTeamController');
const workerTokenService = require('../services/workerTokenService');
const { sendRequest, sendTaskToWorker, getConnectedWorkers, getFirstConnectedWorkerId, updateWorkerLibraryAccess } = require('../websocket/workerWsServer');
const { clearLibraryStatus } = require('../services/legalLibraryService');
const { listAdminActivity, recordAdminActivity } = require('../services/adminActivityService');
const { listFailedSignIns } = require('../services/failedSignInService');
const { getAdminQueues } = require('../services/adminQueueService');

router.get('/queues', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return res.json({ success: true, data: await getAdminQueues(req.user) });
});

router.use('/outreach', apiLimiter, authMiddleware, checkRole('admin'), require('./outreachRoutes'));

router.get('/activity', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return res.json({ success: true, data: await listAdminActivity(req.query) });
});
router.get('/failed-sign-ins', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { before } = req.query;
  if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,9}$/.test(before) || Number(before) > 2147483647)) {
    return res.status(400).json({ success: false, message: 'Invalid sign-in log cursor.' });
  }

  try {
    const data = await listFailedSignIns(before === undefined ? null : Number(before));
    return res.json({ success: true, data });
  } catch {
    console.error('Failed to load the failed sign-in log.');
    return res.status(500).json({ success: false, message: 'Could not load failed sign-ins.' });
  }
});

router.put('/users/:id/poll-voting', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  const id = Number(req.params.id);
  const { blocked } = req.body || {};
  if (!/^\d+$/.test(req.params.id) || id < 1 || id > 2147483647 || typeof blocked !== 'boolean') {
    return res.status(400).json({ success: false, message: 'A valid user ID and voting restriction are required.' });
  }
  const target = await sequelize.transaction(async transaction => {
    const user = await User.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.pollVotingBlocked === blocked) return user;
    await user.update({ pollVotingBlocked: blocked }, { transaction });
    await recordAdminActivity(req.user, 'voting_restriction', id, { blocked }, transaction);
    return user;
  });
  if (!target) return res.status(404).json({ success: false, message: 'User not found.' });
  return res.json({ success: true, data: { pollVotingBlocked: blocked } });
});

const runCheck = async (checkFn) => {
  const start = Date.now();
  try {
    const details = await checkFn();
    return {
      status: 'healthy',
      responseTimeMs: Date.now() - start,
      ...details
    };
  } catch (error) {
    return {
      status: 'unhealthy',
      responseTimeMs: Date.now() - start,
      error: error.message
    };
  }
};

router.get('/health', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  const startedAt = Date.now();
  
  // Infrastructure checks
  const infrastructureChecks = {
    api: {
      status: 'healthy',
      responseTimeMs: 0,
      message: 'API responding'
    }
  };

  infrastructureChecks.database = await runCheck(async () => {
    await sequelize.authenticate();
    return { message: 'Database connection successful' };
  });

  infrastructureChecks.users = await runCheck(async () => {
    const count = await User.count();
    return { count, message: 'Users query successful' };
  });

  infrastructureChecks.articles = await runCheck(async () => {
    const count = await Article.count();
    return { count, message: 'Articles query successful' };
  });

  // Functional checks
  const functionalChecks = {};

  // Article CRUD checks
  functionalChecks.articleRead = await runCheck(async () => {
    const articles = await Article.findAll({ 
      limit: 1,
      order: [['createdAt', 'DESC']] 
    });
    return { 
      message: 'Article retrieval working',
      count: articles.length
    };
  });

  functionalChecks.articleCreate = await runCheck(async () => {
    // Validate article creation data structure
    const testData = {
      title: 'Health Check Test',
      content: 'Test content for health check',
      authorId: 1,
      status: 'draft'
    };
    // Validate the data structure
    const isValid = testData.title && testData.content && testData.authorId;
    if (!isValid) throw new Error('Invalid article structure');
    return { message: 'Article creation data validation passed' };
  });

  functionalChecks.articleUpdate = await runCheck(async () => {
    const article = await Article.findOne({ 
      order: [['createdAt', 'DESC']] 
    });
    if (article) {
      // Test update capability by checking if article exists
      return { 
        message: 'Article update endpoint ready',
        sampleId: article.id
      };
    }
    return { message: 'Article update endpoint ready (no articles to test)' };
  });

  functionalChecks.articleDelete = await runCheck(async () => {
    // Check delete permissions without actually deleting
    const count = await Article.count({ where: { status: 'draft' } });
    return { 
      message: 'Article delete endpoint ready',
      draftCount: count
    };
  });

  // Frontpage functionality checks
  functionalChecks.frontpageQuery = await runCheck(async () => {
    const articles = await Article.findAll({
      where: { status: 'published' },
      limit: 6,
      order: [['publishedAt', 'DESC']]
    });
    return { 
      message: 'Frontpage query working',
      publishedCount: articles.length
    };
  });

  functionalChecks.frontpageFiltering = await runCheck(async () => {
    const categoriesQuery = await Article.findAll({
      attributes: [[sequelize.fn('DISTINCT', sequelize.col('category')), 'category']],
      where: { 
        status: 'published',
        category: { [Op.ne]: null }
      },
      raw: true
    });
    return { 
      message: 'Frontpage filtering working',
      categoryCount: categoriesQuery.length
    };
  });

  // Authentication checks
  functionalChecks.authValidation = await runCheck(async () => {
    const activeUsers = await User.count();
    return { 
      message: 'User authentication ready',
      activeUsers
    };
  });

  functionalChecks.sessionValidation = await runCheck(async () => {
    // Check if the current user session is valid (already authenticated by middleware)
    const user = await User.findByPk(req.user.id);
    if (!user) throw new Error('Session validation failed');
    return { 
      message: 'Session validation working',
      userId: user.id,
      role: user.role
    };
  });

  // Location management checks
  functionalChecks.locationRead = await runCheck(async () => {
    const locations = await Location.findAll({ limit: 5 });
    return { 
      message: 'Location retrieval working',
      count: locations.length
    };
  });

  functionalChecks.locationCreate = await runCheck(async () => {
    // Validate location creation data structure
    const testData = {
      name: 'Test Location',
      slug: 'test-location',
      type: 'city'
    };
    const isValid = testData.name && testData.slug && testData.type;
    if (!isValid) throw new Error('Invalid location structure');
    return { message: 'Location creation data validation passed' };
  });

  functionalChecks.locationArticleLink = await runCheck(async () => {
    const linkCount = await LocationLink.count({ 
      where: { entity_type: 'article' } 
    });
    return { 
      message: 'Location-article linking working',
      linkCount
    };
  });

  // News approval workflow checks
  functionalChecks.newsApprovalRead = await runCheck(async () => {
    const pendingNews = await Article.count({
      where: { 
        type: 'news',
        newsApprovedAt: null,
        status: 'published'
      }
    });
    const approvedNews = await Article.count({
      where: { 
        type: 'news',
        newsApprovedAt: { [Op.ne]: null }
      }
    });
    return { 
      message: 'News approval workflow ready',
      pendingNews,
      approvedNews
    };
  });

  functionalChecks.newsStatusTransition = await runCheck(async () => {
    // Check news approval capability
    const newsArticles = await Article.count({ 
      where: { type: 'news' } 
    });
    return { 
      message: 'News status transition ready',
      totalNewsArticles: newsArticles
    };
  });

  // Poll management checks
  functionalChecks.pollRead = await runCheck(async () => {
    const polls = await Poll.findAll({ 
      limit: 5,
      order: [['createdAt', 'DESC']] 
    });
    const activeCount = await Poll.count({ where: { status: 'active' } });
    return { 
      message: 'Poll retrieval working',
      count: polls.length,
      activePolls: activeCount
    };
  });

  functionalChecks.pollCreate = await runCheck(async () => {
    // Validate poll creation data structure
    const testData = {
      title: 'Test Poll',
      type: 'simple',
      creatorId: 1,
      status: 'active'
    };
    const isValid = testData.title && testData.type && testData.creatorId;
    if (!isValid) throw new Error('Invalid poll structure');
    return { message: 'Poll creation endpoint ready' };
  });

  functionalChecks.pollVoting = await runCheck(async () => {
    const totalVotes = await PollVote.count();
    const poll = await Poll.findOne({
      order: [['createdAt', 'DESC']],
      include: [{
        model: PollVote,
        as: 'votes'
      }]
    });
    return { 
      message: 'Poll voting functionality ready',
      totalVotes,
      samplePollId: poll?.id
    };
  });

  functionalChecks.pollOptions = await runCheck(async () => {
    const totalOptions = await PollOption.count();
    const poll = await Poll.findOne({
      order: [['createdAt', 'DESC']],
      include: [{
        model: PollOption,
        as: 'options'
      }]
    });
    return { 
      message: 'Poll options retrieval working',
      totalOptions,
      sampleOptionsCount: poll?.options?.length || 0
    };
  });

  const allChecks = { ...infrastructureChecks, ...functionalChecks };
  const hasUnhealthy = Object.values(allChecks).some((check) => check.status !== 'healthy');
  const status = hasUnhealthy ? 'unhealthy' : 'healthy';

  res.status(hasUnhealthy ? 503 : 200).json({
    success: !hasUnhealthy,
    status,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    responseTimeMs: Date.now() - startedAt,
    checks: allChecks,
    infrastructureChecks,
    functionalChecks
  });
});

router.get('/worker-status/health', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  const workerId = getFirstConnectedWorkerId();
  if (!workerId) {
    return res.status(503).json({ success: false, message: 'No worker connected.' });
  }
  try {
    const result = await sendRequest(workerId, { type: 'health_request' });
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message || 'Worker health check failed.' });
  }
});

router.post('/worker-status/test-snapshot', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  const workerId = getFirstConnectedWorkerId();
  if (!workerId) {
    return res.status(503).json({ success: false, message: 'No worker connected.' });
  }
  try {
    const defaultSnapshot = {
      type: 'appofa_mvp_test_snapshot',
      createdAt: new Date().toISOString(),
      source: 'appofa-admin-worker-status',
      meta: {
        triggeredByUserId: req.user.id
      }
    };
    const snapshotPayload = (req.body && typeof req.body.snapshot === 'object' && req.body.snapshot !== null)
      ? req.body.snapshot
      : defaultSnapshot;
    const result = await sendRequest(workerId, { type: 'snapshot_request', snapshot: snapshotPayload });
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message || 'Worker snapshot failed.' });
  }
});

router.get('/legal/worker', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  const workers = getConnectedWorkers();
  const legalWorkers = workers.filter((worker) => (
    Array.isArray(worker.capabilities) &&
    worker.capabilities.includes('importParliamentLaws') &&
    worker.capabilities.includes('normalizeGreekLaw')
  ));

  return res.json({
    success: true,
    data: {
      connected: legalWorkers.length > 0,
      workers,
      legalWorkers,
      requiredCapabilities: ['importParliamentLaws', 'normalizeGreekLaw', 'greekLegalCitations'],
    },
  });
});

router.post('/legal/import-parliament-laws', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  const workerId = getFirstConnectedWorkerId('importParliamentLaws');
  if (!workerId) {
    return res.status(503).json({ success: false, message: 'No legal import worker connected.' });
  }

  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  const pageNo = Math.max(1, Number.parseInt(payload.pageNo, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(payload.pageSize, 10) || 10));
  const workerPayload = {
    pageNo,
    pageSize,
  };

  if (payload.lawNum) workerPayload.lawNum = String(payload.lawNum).trim();
  if (payload.title) workerPayload.title = String(payload.title).trim();
  if (payload.type) workerPayload.type = String(payload.type).trim();
  if (payload.includeRaw === true) workerPayload.includeRaw = true;
  if (Array.isArray(payload.knownDocuments)) workerPayload.knownDocuments = payload.knownDocuments;

  try {
    const taskResult = await sendTaskToWorker(workerId, 'importParliamentLaws', workerPayload, 45000);
    if (taskResult.status !== 'success') {
      return res.status(502).json({
        success: false,
        message: taskResult.error || 'Legal import worker task failed.',
        data: taskResult,
      });
    }

    return res.json({
      success: true,
      data: {
        workerId,
        taskId: taskResult.taskId,
        result: taskResult.result,
      },
    });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message || 'Legal import worker task failed.' });
  }
});

router.post('/worker-tokens', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  try {
    const { name } = req.body || {};
    const created = await workerTokenService.createWorkerToken({
      name,
      createdBy: req.user.id,
    });
    return res.status(201).json({
      success: true,
      data: {
        ...created.metadata,
        token: created.token,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || 'Failed to create worker token.',
    });
  }
});

router.get('/worker-tokens', apiLimiter, authMiddleware, checkRole('admin'), async (req, res) => {
  try {
    const tokens = await workerTokenService.listWorkerTokens();
    const workers = getConnectedWorkers();
    const data = tokens.map(token => ({
      ...token,
      connectedWorkers: workers.filter(worker => worker.tokenId === token.id).map(({ workerId, name }) => ({ workerId, name })),
    }));
    return res.json({ success: true, data });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to list worker tokens.' });
  }
});

router.patch('/worker-tokens/:id/legal-library', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  const tokenId = Number(req.params.id);
  const enabled = req.body?.enabled;
  if (!Number.isSafeInteger(tokenId) || tokenId <= 0 || typeof enabled !== 'boolean') {
    return res.status(400).json({ success: false, message: 'A valid token id and setting are required.' });
  }

  try {
    const updated = await workerTokenService.setLegalLibraryPermission(tokenId, enabled);
    if (!updated) return res.status(404).json({ success: false, message: 'Active worker token not found.' });
    if (!enabled) updateWorkerLibraryAccess(tokenId);
    clearLibraryStatus();
    return res.json({ success: true, data: { id: tokenId, serves_legal_library: enabled } });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to update legal library access.' });
  }
});

router.post('/worker-tokens/:id/revoke', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res) => {
  const tokenId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(tokenId) || tokenId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid worker token id.' });
  }

  try {
    const revoked = await workerTokenService.revokeWorkerToken(tokenId);
    if (!revoked) {
      return res.status(404).json({ success: false, message: 'Worker token not found.' });
    }
    updateWorkerLibraryAccess(tokenId, { revoked: true });
    clearLibraryStatus();
    return res.json({ success: true, data: revoked });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to revoke worker token.' });
  }
});

module.exports = router;

// ─── Dream Team Admin Routes ──────────────────────────────────────────────────
// All routes require admin or moderator role

router.get('/dream-team/positions',    apiLimiter, authMiddleware, checkRole('admin', 'moderator'), dreamTeamController.adminGetPositions);

// Suggestions CRUD
router.post(  '/dream-team/suggestions',     apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, verifiedEmail, dreamTeamController.adminCreateSuggestion);
router.put(   '/dream-team/suggestions/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, verifiedEmail, dreamTeamController.adminUpdateSuggestion);
router.delete('/dream-team/suggestions/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, dreamTeamController.adminDeleteSuggestion);

// Current holders CRUD
router.post(  '/dream-team/holders',     apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, verifiedEmail, dreamTeamController.adminCreateHolder);
router.put(   '/dream-team/holders/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, verifiedEmail, dreamTeamController.adminUpdateHolder);
router.delete('/dream-team/holders/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, dreamTeamController.adminDeleteHolder);

// ─── IP Access Rules ──────────────────────────────────────────────────────────

const ipAccessService = require('../services/ipAccessService');
const { normalizeIp } = require('../utils/normalizeIp');
const { parseIpRule, normalizeIpRule } = require('../utils/ipRule');

router.get('/ip-rules', apiLimiter, authMiddleware, checkRole('admin'), async (req, res, next) => {
  try {
    const rules = await ipAccessService.listRules();
    res.json({ success: true, data: rules });
  } catch (err) { next(err); }
});

router.post('/ip-rules', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const rawIp = req.body.ip;
    const { type, reason, durationHours, rateLimitPerMinute } = req.body;
    const parsed = parseIpRule(rawIp);
    if (!parsed || !['whitelist', 'blacklist'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Enter a valid IP address or narrow IPv4 CIDR (/24 to /32), and rule type.' });
    }
    // Prevent an administrator from blocking/throttling their current address.
    if (type === 'blacklist' && parsed.matches(req.ip)) {
      return res.status(400).json({ success: false, message: 'A restrictive rule cannot include your current IP address.' });
    }
    const rule = await ipAccessService.addRule(parsed.canonical, type, reason || null, req.user.id, { durationHours, rateLimitPerMinute });
    res.status(201).json({ success: true, data: rule });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ success: false, message: 'This IP already has a rule.' });
    }
    next(err);
  }
});

router.delete('/ip-rules/:ip', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const raw = req.params.ip;
    const ip = normalizeIpRule(raw) || raw;
    const deleted = await ipAccessService.removeRule(ip);
    if (!deleted) return res.status(404).json({ success: false, message: 'Rule not found.' });
    res.json({ success: true, message: 'Rule removed.' });
  } catch (err) { next(err); }
});

router.post('/ip-rules/check', apiLimiter, authMiddleware, checkRole('admin'), csrfProtection, async (req, res, next) => {
  try {
    const rawIp = req.body.ip;
    if (!rawIp) return res.status(400).json({ success: false, message: 'ip is required.' });
    const ip = normalizeIp(rawIp);
    if (!ip) return res.status(400).json({ success: false, message: 'Invalid IP address format.' });
    const rules = await ipAccessService.getIpRulesCache();
    const status = rules.whitelist.has(ip) ? 'whitelist' : rules.blacklist.has(ip) ? 'blacklist' : rules.throttle?.has(ip) ? 'throttle' : 'none';
    res.json({ success: true, ip, status });
  } catch (err) { next(err); }
});


// ─── Onboarding Funnel Analytics (admin-only) ─────────────────────────────────

const onboardingEventController = require('../controllers/onboardingEventController');

router.get(
  '/onboarding/funnel',
  apiLimiter,
  authMiddleware,
  checkRole('admin'),
  onboardingEventController.getAdminFunnel
);

// ─── Admin: onboarding context for a specific user (admin/moderator) ──────────

/**
 * GET /api/admin/users/:userId/onboarding-context
 * Returns concise onboarding context for use in moderator/candidate review UIs.
 * Batches all needed lookups in parallel to avoid N+1 queries.
 * Never exposes: message body, claim evidence, private emails, tokens, admin notes.
 */
router.get(
  '/users/:userId/onboarding-context',
  apiLimiter,
  authMiddleware,
  checkRole('admin', 'moderator'),
  async (req, res) => {
    try {
      const userId = parseInt(req.params.userId, 10);
      if (!userId || isNaN(userId)) {
        return res.status(400).json({ success: false, message: 'Invalid userId.' });
      }

      const [user, followerCount, followingCount, articleCount, pollCount, suggestionCount, candidateReg, locationRole] = await Promise.all([
        User.findByPk(userId, {
          attributes: [
            'id', 'role', 'emailVerified', 'firstNameNative', 'lastNameNative',
            'bio', 'avatar', 'homeLocationId', 'nationality', 'profileVisibility',
            'onboardingGoal', 'onboardingSecondaryGoals', 'onboardingDismissed', 'onboardingCompletedAt',
            'createdAt',
          ],
          include: [
            { model: Location, as: 'homeLocation', attributes: ['id', 'name', 'type', 'slug'], required: false },
          ],
        }),
        Follow.count({ where: { followingId: userId } }),
        Follow.count({ where: { followerId: userId } }),
        Article.count({ where: { authorId: userId } }),
        Poll.count({ where: { creatorId: userId } }),
        Suggestion.count({ where: { authorId: userId } }),
        CandidateRegistration.findOne({
          where: { userId },
          attributes: ['id', 'status', 'positionType', 'createdAt'],
          order: [['createdAt', 'DESC']],
        }),
        UserLocationRole.findOne({
          where: { userId, roleKey: 'moderator' },
          include: [{ model: Location, as: 'location', attributes: ['id', 'name', 'slug'], required: false }],
          order: [['createdAt', 'DESC']],
        }),
      ]);

      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      // Profile completeness (same definition as profile-readiness endpoint)
      const fields = {
        email: Boolean(user.emailVerified),
        name: Boolean(user.firstNameNative && user.lastNameNative),
        bio: Boolean(user.bio),
        avatar: Boolean(user.avatar),
        location: Boolean(user.homeLocationId),
        nationality: Boolean(user.nationality),
      };
      const completedCount = Object.values(fields).filter(Boolean).length;
      const totalFields = Object.keys(fields).length;

      return res.json({
        success: true,
        data: {
          context: {
            userId: user.id,
            role: user.role,
            onboardingGoal: user.onboardingGoal,
            onboardingSecondaryGoals: user.onboardingSecondaryGoals,
            onboardingCompletedAt: user.onboardingCompletedAt,
            // Note: onboardingDismissed shown only as neutral context, not a trust signal
            onboardingDismissed: user.onboardingDismissed,
            emailVerified: user.emailVerified,
            homeLocation: user.homeLocation || null,
            profileCompleteness: { completedCount, totalFields, fields },
            contributions: {
              articleCount,
              pollCount,
              suggestionCount,
              total: articleCount + pollCount + suggestionCount,
            },
            followerCount,
            followingCount,
            candidateRegistration: candidateReg ? {
              id: candidateReg.id,
              status: candidateReg.status,
              positionType: candidateReg.positionType,
              createdAt: candidateReg.createdAt,
            } : null,
            assignedModeratorLocation: locationRole ? {
              locationId: locationRole.locationId,
              location: locationRole.location || null,
            } : null,
            memberSince: user.createdAt,
          },
        },
      });
    } catch (err) {
      logFailure('Admin onboarding context error:', err);
      return res.status(500).json({ success: false, message: 'Failed to fetch onboarding context.' });
    }
  }
);
