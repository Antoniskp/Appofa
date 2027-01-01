const verifiedEmail = require('../middleware/verifiedEmail');
const express = require('express');
const router = express.Router();
const pollController = require('../controllers/pollController');
const { getPollEmbed } = require('../services/pollEmbedService');
const pollAttachmentController = require('../controllers/pollAttachmentController');
const pollAttachmentUpload = require('../middleware/pollAttachmentUpload');
const commentController = require('../controllers/commentController');
const authMiddleware = require('../middleware/auth');
const optionalAuthMiddleware = require('../middleware/optionalAuth');
const csrfProtection = require('../middleware/csrfProtection');
const { apiLimiter, createLimiter, uploadLimiter, anonVoteLimiter, authVoteLimiter } = require('../middleware/rateLimiter');
const { getCookie } = require('../utils/cookies');
const { CSRF_COOKIE, CSRF_HEADER, ensureCsrfToken } = require('../utils/csrf');

// Optional CSRF protection - works for both authenticated and unauthenticated users
const optionalCsrfProtection = (req, res, next) => {
  const token = getCookie(req, CSRF_COOKIE);
  const headerToken = req.headers[CSRF_HEADER];
  const method = req.method.toUpperCase();

  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  // For unauthenticated users, allow requests without CSRF if no token is present
  // But if token is present, it must be valid
  if (!req.user) {
    if (token && headerToken) {
      // Validate CSRF for unauthenticated user
      if (token !== headerToken || !ensureCsrfToken(token, null)) {
        return res.status(403).json({
          success: false,
          message: 'Invalid CSRF token.'
        });
      }
    }
    return next();
  }

  // For authenticated users, CSRF is required
  if (!token || !headerToken || token !== headerToken) {
    return res.status(403).json({
      success: false,
      message: 'Invalid CSRF token.'
    });
  }

  if (!ensureCsrfToken(token, req.user.id)) {
    return res.status(403).json({
      success: false,
      message: 'Invalid CSRF token.'
    });
  }

  return next();
};

// Public routes with optional authentication
router.post('/attachments', uploadLimiter, authMiddleware, csrfProtection, pollAttachmentUpload, pollAttachmentController.upload);
router.delete('/attachments/:attachmentId', apiLimiter, authMiddleware, csrfProtection, pollAttachmentController.remove);
router.get('/attachments/:attachmentId/file', optionalAuthMiddleware, apiLimiter, pollAttachmentController.file);
router.get('/voting-intention', optionalAuthMiddleware, apiLimiter, async (req, res, next) => {
  try {
    const result = await require('../services/votingIntentionService').getCurrent(req.user, req.ip, req.headers['user-agent']);
    res.status(result.status || 200).json(result);
  } catch (error) { next(error); }
});
router.post('/voting-intention', createLimiter, authMiddleware, csrfProtection, verifiedEmail, async (req, res, next) => {
  try {
    const result = await require('../services/votingIntentionService').create(req.user, req.body);
    res.status(result.success ? 201 : result.status).json(result);
  } catch (error) { next(error); }
});
router.get('/', optionalAuthMiddleware, apiLimiter, pollController.getAllPolls);
router.get('/category-counts', apiLimiter, pollController.getCategoryCounts);
router.get('/embed/:key', apiLimiter, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const data = await getPollEmbed(req.params.key);
    if (!data) return res.status(404).json({ success: false });
    return res.json({ success: true, data });
  } catch (error) { next(error); }
});
router.get('/my-voted', apiLimiter, authMiddleware, pollController.getMyVotedPolls);
router.get('/:id', optionalAuthMiddleware, apiLimiter, pollController.getPollById);
router.get('/:id/results', optionalAuthMiddleware, apiLimiter, pollController.getResults);
router.get('/:id/export', apiLimiter, authMiddleware, pollController.exportPoll);

// Voting route - optionalAuth runs first so all per-request limiters can check req.user correctly.
router.delete('/:id/vote', optionalAuthMiddleware, apiLimiter, optionalCsrfProtection, pollController.withdrawVote);
router.post('/:id/vote', optionalAuthMiddleware, apiLimiter, anonVoteLimiter, authVoteLimiter, optionalCsrfProtection, verifiedEmail.orGuest, pollController.votePoll);

// Protected routes - require authentication
router.post('/', createLimiter, authMiddleware, csrfProtection, verifiedEmail, pollController.createPoll);
router.put('/:id', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, pollController.updatePoll);
router.delete('/:id', apiLimiter, authMiddleware, csrfProtection, pollController.deletePoll);
router.post('/:id/options', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, pollController.addPollOption);

// Comment settings - poll creator or admin/moderator
router.patch('/:id/comment-settings', apiLimiter, authMiddleware, csrfProtection, commentController.updatePollCommentSettings);

module.exports = router;
