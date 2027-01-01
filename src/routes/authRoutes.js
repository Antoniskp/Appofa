const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/auth');
const optionalAuthMiddleware = require('../middleware/optionalAuth');
const csrfProtection = require('../middleware/csrfProtection');
const checkRole = require('../middleware/checkRole');
const logFailedSignIn = require('../middleware/logFailedSignIn');
const {
  loginLimiter,
  registerLimiter,
  apiLimiter,
  uploadLimiter,
  passwordResetRequestLimiter,
  passwordResetAttemptLimiter,
  emailCodeRequestLimiter,
  emailCodeVerifyLimiter,
} = require('../middleware/rateLimiter');
const { avatarUpload } = require('../middleware/upload');
const { MAX_IMAGE_BYTES } = require('../services/mediaService');

// CSRF token refresh - allows authenticated users to get a fresh CSRF token
router.get('/csrf', optionalAuthMiddleware, apiLimiter, authMiddleware, authController.refreshCsrf);

// Public routes with rate limiting
router.post('/register', registerLimiter, authController.register);
router.post('/login', logFailedSignIn('password'), loginLimiter, authController.login);
router.post('/forgot-password', passwordResetRequestLimiter, authController.forgotPassword);
router.post('/reset-password', passwordResetAttemptLimiter, authController.resetPassword);
router.get('/verify-email', apiLimiter, authController.verifyEmail);
// Passwordless sign-in / sign-up with a 6-digit email code (also verifies the address)
router.post('/email-code/request', logFailedSignIn('email_code_request'), emailCodeRequestLimiter, authController.requestEmailCode);
router.post('/email-code/verify', logFailedSignIn('email_code'), emailCodeVerifyLimiter, authController.verifyEmailCode);
router.post('/resend-verification', apiLimiter, authMiddleware, csrfProtection, authController.resendVerification);

// OAuth routes
router.get('/oauth/config', apiLimiter, authController.getOAuthConfig);
router.get('/github', optionalAuthMiddleware, apiLimiter, authController.initiateGithubOAuth);
router.get('/github/callback', apiLimiter, optionalAuthMiddleware, authController.githubCallback);
router.get('/google', optionalAuthMiddleware, apiLimiter, authController.initiateGoogleOAuth);
router.get('/google/callback', apiLimiter, optionalAuthMiddleware, authController.googleCallback);

// Protected routes with rate limiting
router.get('/profile/export', apiLimiter, authMiddleware, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const data = await require('../services/accountExport')(req.user.id);
  return res.json({ success: true, data });
});
router.use('/municipal-declarations', require('./municipalDeclarations'));
router.get('/profile', apiLimiter, authMiddleware, authController.getProfile);
router.put('/profile', apiLimiter, authMiddleware, csrfProtection, authController.updateProfile);
router.get('/profile/vote-showcase', apiLimiter, authMiddleware, authController.getProfileVoteShowcase);
router.put('/profile/vote-showcase', apiLimiter, authMiddleware, csrfProtection, authController.updateProfileVoteShowcase);
router.put('/avatar-source', apiLimiter, authMiddleware, csrfProtection, authController.updateAvatarSource);
router.put('/password', apiLimiter, authMiddleware, csrfProtection, authController.updatePassword);
router.delete('/github/unlink', apiLimiter, authMiddleware, csrfProtection, authController.unlinkGithub);
router.delete('/google/unlink', apiLimiter, authMiddleware, csrfProtection, authController.unlinkGoogle);
router.post('/logout', apiLimiter, authMiddleware, csrfProtection, authController.logout);
router.delete('/profile', apiLimiter, authMiddleware, csrfProtection, authController.deleteAccount);
router.get('/users', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), authController.getUsers);
router.get('/users/admin', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), authController.getAdminUsers);
router.get('/users/stats', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), authController.getUserStats);
router.put('/users/:id/role', apiLimiter, authMiddleware, csrfProtection, checkRole('admin'), authController.updateUserRole);
router.put('/users/:id/verify', apiLimiter, authMiddleware, csrfProtection, checkRole('admin', 'moderator'), authController.verifyUser);
router.delete('/users/:id', apiLimiter, authMiddleware, csrfProtection, checkRole('admin'), authController.adminDeleteUser);

// Public during signup; authenticated users can also use it while editing their own profile.
router.get('/check-username', optionalAuthMiddleware, apiLimiter, authController.checkUsernameAvailability);

// Public search endpoint (guests see public profiles only; authenticated users see registered+public)
router.get('/users/contact-people', apiLimiter, authController.getContactPeople);
router.get('/users/directory', optionalAuthMiddleware, apiLimiter, authController.getDirectory);
router.get('/users/search', optionalAuthMiddleware, apiLimiter, authController.searchUsers);

// Public profile endpoints with visibility enforcement
router.get('/users/:id/public', optionalAuthMiddleware, apiLimiter, authController.getPublicUserProfile);
router.get('/users/username/:username/public', optionalAuthMiddleware, apiLimiter, authController.getPublicUserProfileByUsername);

// Public stats route
router.get('/users/public-stats', apiLimiter, authController.getPublicUserStats);

// Avatar upload: authenticated user uploads their own avatar (overwrites previous)
router.post('/me/avatar', uploadLimiter, authMiddleware, csrfProtection, (req, res, next) => {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (!err) return next();
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : (err.status || 400);
    const maxMb = Math.max(1, Math.floor(MAX_IMAGE_BYTES / (1024 * 1024)));
    const message = err.code === 'LIMIT_FILE_SIZE' ? `File too large. Maximum size is ${maxMb} MB.` : err.message;
    return res.status(status).json({ success: false, message });
  });
}, authController.uploadAvatar);

// Onboarding endpoints
router.get('/onboarding', apiLimiter, authMiddleware, authController.getOnboarding);
router.put('/onboarding', apiLimiter, authMiddleware, csrfProtection, authController.updateOnboarding);

// Creator contribution summary (authenticated)
router.get('/contribution-summary', apiLimiter, authMiddleware, authController.getContributionSummary);

// Creator workspace: my contributions with status grouping (authenticated, scoped to req.user)
router.get('/my-contributions', apiLimiter, authMiddleware, authController.getMyContributions);

// Independent: own public profile readiness summary (authenticated, scoped to req.user)
router.get('/profile-readiness', apiLimiter, authMiddleware, authController.getProfileReadiness);

module.exports = router;
