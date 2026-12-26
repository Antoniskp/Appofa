const verifiedEmail = require('../middleware/verifiedEmail');
const express = require('express');
const router = express.Router();
const articleController = require('../controllers/articleController');
const commentController = require('../controllers/commentController');
const authMiddleware = require('../middleware/auth');
const csrfProtection = require('../middleware/csrfProtection');
const optionalAuthMiddleware = require('../middleware/optionalAuth');
const checkRole = require('../middleware/checkRole');
const { apiLimiter, createLimiter } = require('../middleware/rateLimiter');

// Public routes with optional authentication and rate limiting
router.get('/', optionalAuthMiddleware, apiLimiter, articleController.getAllArticles);
router.get('/category-counts', apiLimiter, articleController.getCategoryCounts);
router.get('/:id', optionalAuthMiddleware, apiLimiter, articleController.getArticleById);

// Protected routes - require authentication and rate limiting
function verifyPublication(req, res, next) {
  if (req.body?.status === 'draft' || (req.method === 'POST' && req.body?.status == null)) return next();
  return verifiedEmail(req, res, next);
}

router.post('/', createLimiter, authMiddleware, csrfProtection, verifyPublication, articleController.createArticle);

// Update - author can update their own, admin/editor can update all
router.put('/:id', apiLimiter, authMiddleware, csrfProtection, verifyPublication, articleController.updateArticle);

// Delete - author can delete their own, admin can delete all
router.delete('/:id', apiLimiter, authMiddleware, csrfProtection, articleController.deleteArticle);

// Approve news - moderator/admin only
router.post('/:id/approve-news', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, checkRole('admin', 'moderator'), articleController.approveNews);

// Comment settings - article author, editor, or admin
router.patch('/:id/comment-settings', apiLimiter, authMiddleware, csrfProtection, commentController.updateArticleCommentSettings);

module.exports = router;
