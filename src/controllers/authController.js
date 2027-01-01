const { recordAttempt } = require('../services/signInStats');
const authService = require('../services/authService');
const oauthService = require('../services/oauthService');
const emailCodeAuthService = require('../services/emailCodeAuthService');
const { getDirectory, institutionalRoles, publicRoles } = require('../services/personDirectory');
const userService = require('../services/userService');
const profileVoteShowcase = require('../services/profileVoteShowcaseService');
const badgeService = require('../services/badgeService');
const { User, Article, Poll, Suggestion, CandidateRegistration, Follow } = require('../models');
const { generateCsrfToken, storeCsrfToken, ensureCsrfToken, CSRF_COOKIE } = require('../utils/csrf');
const { getCookie } = require('../utils/cookies');
const { getSessionMaxAgeMs } = require('../config/session');
const { VALID_EMPLOYMENT_TYPES, VALID_SERVICE_MODES } = require('../utils/professionTaxonomy');
require('dotenv').config();

const AUTH_COOKIE = 'auth_token';
const { randomBytes } = require('node:crypto');

const authCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: getSessionMaxAgeMs(),
  path: '/'
};

const csrfCookieOptions = {
  httpOnly: false,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: getSessionMaxAgeMs(),
  path: '/'
};

const setAuthCookies = (res, token, userId) => {
  res.cookie(AUTH_COOKIE, token, authCookieOptions);
  const csrfToken = generateCsrfToken();
  storeCsrfToken(csrfToken, userId);
  res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions);
};

const ensureUserCsrfCookie = (req, res, userId) => {
  const existingToken = getCookie(req, CSRF_COOKIE);
  if (existingToken && ensureCsrfToken(existingToken, userId)) {
    return;
  }
  const csrfToken = generateCsrfToken();
  storeCsrfToken(csrfToken, userId);
  res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions);
};

const clearAuthCookies = (res) => {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
  res.clearCookie(CSRF_COOKIE, { path: '/' });
};

const sendPublicProfile = async (res, user, viewer) => {
  const [featuredVotes, assignments] = await Promise.all([
    profileVoteShowcase.getPublicEntries(user, viewer),
    institutionalRoles([user.id]),
  ]);
  const roles = publicRoles(user, assignments.get(user.id));
  return res.json({ success: true, data: { user: { ...user.toJSON(), featuredVotes, publicRoles: roles } } });
};

const sendShowcaseResult = (res, result) => {
  if (result.status) return res.status(result.status).json({ success: false, message: result.message });
  return res.json({ success: true, data: result.data });
};

const authController = {
  // Register a new user
  register: async (req, res) => {
    try {
      if (req.body?.termsVersion !== '2027-01' || req.body?.age16Confirmed !== true) {
        return res.status(400).json({ success: false, message: 'Απαιτείται επιβεβαίωση ηλικίας και αποδοχή των όρων.' });
      }
      const { user, token } = await authService.registerUser(req.body);
      setAuthCookies(res, token, user.id);
      res.status(201).json({
        success: true,
        message: 'User registered successfully.',
        data: {
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            emailVerified: user.emailVerified,
            firstNameNative: user.firstNameNative,
            lastNameNative: user.lastNameNative,
            avatar: user.avatar,
            avatarColor: user.avatarColor
          }
        }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Registration error:', error);
      res.status(500).json({ success: false, message: 'Error registering user.' });
    }
  },

  // Login user
  login: async (req, res) => {
    try {
      const { email, password } = req.body;
      const { user, token } = await authService.loginUser(email, password);
      setAuthCookies(res, token, user.id);
      res.status(200).json({
        success: true,
        message: 'Login successful.',
        data: {
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            emailVerified: user.emailVerified,
            firstNameNative: user.firstNameNative,
            lastNameNative: user.lastNameNative,
            avatar: user.avatar,
            avatarColor: user.avatarColor,
            homeLocationId: user.homeLocationId,
            electoralDistrictSlug: user.electoralDistrictSlug
          }
        }
      });
    } catch (error) {
      if (error.status) {
        const safeCode = ['RESET_TOKEN_INVALID', 'RESET_TOKEN_EXPIRED'].includes(error.code)
          ? error.code
          : undefined;
        return res.status(error.status).json({
          success: false,
          message: error.message,
          ...(safeCode ? { code: safeCode } : {}),
        });
      }
      console.error('Login error:', error);
      res.status(500).json({ success: false, message: 'Error logging in.' });
    }
  },

  // Send a 6-digit sign-in code. Same response whether or not the account exists.
  requestEmailCode: async (req, res) => {
    try {
      const { email, locale } = req.body || {};
      const codeRequest = await emailCodeAuthService.requestEmailCode({ email, locale });
      return res.status(200).json({
        success: true,
        message: 'If the address is valid, a sign-in code has been sent.',
        data: codeRequest,
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
          ...(error.code ? { code: error.code } : {}),
          ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
        });
      }
      console.error('Request email code error:', error);
      return res.status(500).json({ success: false, message: 'Error sending sign-in code.' });
    }
  },

  // Check a sign-in code; signs in, or creates the account for a new address.
  verifyEmailCode: async (req, res) => {
    try {
      if (req.body?.termsVersion !== '2027-01' || req.body?.age16Confirmed !== true) {
        return res.status(400).json({ success: false, message: 'Απαιτείται επιβεβαίωση ηλικίας και αποδοχή των όρων.' });
      }
      const { email, code, locale, newsletterOptIn } = req.body || {};
      const { user, token, isNewUser } = await emailCodeAuthService.verifyEmailCode({ email, code, locale, newsletterOptIn });
      setAuthCookies(res, token, user.id);
      return res.status(isNewUser ? 201 : 200).json({
        success: true,
        message: isNewUser ? 'Account created.' : 'Login successful.',
        data: {
          isNewUser,
          claimedVotes: 0,
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            emailVerified: user.emailVerified,
            firstNameNative: user.firstNameNative,
            lastNameNative: user.lastNameNative,
            avatar: user.avatar,
            avatarColor: user.avatarColor
          }
        }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
          ...(error.code ? { code: error.code } : {}),
        });
      }
      console.error('Verify email code error:', error);
      return res.status(500).json({ success: false, message: 'Error signing in.' });
    }
  },

  forgotPassword: async (req, res) => {
    const genericMessage = 'If an account with that email exists, a password reset link has been sent.';
    try {
      await authService.requestPasswordReset(req.body?.email);
      return res.status(200).json({ success: true, message: genericMessage });
    } catch (error) {
      if (error.status === 400) {
        return res.status(400).json({ success: false, message: error.message });
      }
      console.error('Forgot password error:', error);
      return res.status(200).json({ success: true, message: genericMessage });
    }
  },

  resetPassword: async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      await authService.resetPasswordWithToken(token, newPassword);
      return res.status(200).json({
        success: true,
        message: 'Password reset successful. Please log in again.',
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Reset password error:', error);
      return res.status(500).json({ success: false, message: 'Error resetting password.' });
    }
  },

  verifyEmail: async (req, res) => {
    const { token } = req.query;
    try {
      await authService.verifyEmailWithToken(token);
      return res.status(200).json({ success: true, message: 'Email verified successfully.' });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message, code: error.code });
      }
      console.error('Verify email error:', error);
      return res.status(500).json({ success: false, message: 'Error verifying email.' });
    }
  },

  resendVerification: async (req, res) => {
    try {
      const result = await authService.resendVerificationEmail(req.user.id, req.body?.email);
      return res.status(200).json({ success: true, message: result.message });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Resend verification error:', error);
      return res.status(500).json({ success: false, message: 'Error resending verification email.' });
    }
  },

  // Get current user profile
  getProfile: async (req, res) => {
    try {
      const userJson = await userService.getUserProfile(req.user.id);
      setAuthCookies(res, authService.generateToken(req.user), req.user.id);
      res.status(200).json({ success: true, data: { user: userJson } });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get profile error:', error);
      res.status(500).json({ success: false, message: 'Error fetching user profile.' });
    }
  },

  // Update current user profile (excluding email)
  updateProfile: async (req, res) => {
    try {
      const updatedUser = await userService.updateUserProfile(req.user.id, req.body);
      badgeService.evaluate(req.user.id).catch(err => console.error('Badge evaluation error:', err));
      res.status(200).json({
        success: true,
        message: 'Profile updated successfully.',
        data: { user: updatedUser }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Update profile error:', error);
      res.status(500).json({ success: false, message: 'Error updating profile.' });
    }
  },

  // Update current user password
  updatePassword: async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const user = await User.findByPk(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      if (user.password === null) {
        await authService.setPassword(req.user.id, newPassword);
      } else {
        await authService.changePassword(req.user.id, currentPassword, newPassword);
      }
      await user.reload();
      setAuthCookies(res, authService.generateToken(user), user.id);
      res.status(200).json({ success: true, message: 'Password updated successfully.' });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Update password error:', error);
      res.status(500).json({ success: false, message: 'Error updating password.' });
    }
  },

  // Get all users (admin/moderator only) — legacy, fetches all at once
  getUsers: async (req, res) => {
    try {
      const { users, stats } = await userService.getUsers(req.user.id, req.user.role);
      res.status(200).json({ success: true, data: { users, stats } });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get users error:', error);
      res.status(500).json({ success: false, message: 'Error fetching users.' });
    }
  },

  // Get users with server-side pagination/filtering (admin/moderator only)
  getAdminUsers: async (req, res) => {
    try {
      const { userId, search, role, verified, placeholder, page, limit } = req.query;
      const result = await userService.getAdminUsers(req.user.id, req.user.role, {
        userId, search, role, verified, placeholder, page, limit
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get admin users error:', error);
      res.status(500).json({ success: false, message: 'Error fetching users.' });
    }
  },

  // Get user statistics (admin/moderator only)
  getUserStats: async (req, res) => {
    try {
      const stats = await userService.getUserStats(req.user.id, req.user.role);
      res.status(200).json({ success: true, data: stats });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get user stats error:', error);
      res.status(500).json({ success: false, message: 'Error fetching user stats.' });
    }
  },

  // Update user role (admin/moderator only)
  updateUserRole: async (req, res) => {
    try {
      const { id } = req.params;
      const { role, locationId } = req.body;
      const { user, stats, roleAlreadySet } = await userService.updateUserRole(
        req.user.id,
        req.user.role,
        id,
        role,
        locationId
      );
      res.status(200).json({
        success: true,
        message: roleAlreadySet ? 'User already has the requested role.' : 'User role updated successfully.',
        data: {
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            firstNameNative: user.firstNameNative,
            lastNameNative: user.lastNameNative,
            homeLocationId: user.homeLocationId,
            homeLocation: user.homeLocation,
            createdAt: user.createdAt
          },
          stats
        }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Update user role error:', error);
      res.status(500).json({ success: false, message: 'Error updating user role.' });
    }
  },

  getUserStatsForModeratorScope: async (moderatorUserId) => {
    return userService.getUserStatsForModeratorScope(moderatorUserId);
  },

  // GitHub OAuth initiation
  initiateGithubOAuth: async (req, res) => {
    try {
      const mode = req.query.mode || 'login';
      const browserToken = randomBytes(32).toString('hex');
      const { authUrl } = oauthService.initiateGithubOAuth(mode, browserToken, req.user, req.query.termsVersion === '2027-01' && req.query.age16Confirmed === 'true');
      res.set('Cache-Control', 'no-store');
      res.cookie('oauth_github', browserToken, { ...authCookieOptions, maxAge: 10 * 60 * 1000 });
      res.status(200).json({ success: true, data: { authUrl } });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('GitHub OAuth initiation error:', error);
      res.status(500).json({ success: false, message: 'Error initiating GitHub OAuth.' });
    }
  },

  // GitHub OAuth callback
  githubCallback: async (req, res) => {
    try {
      const { code, state } = req.query;
      const result = await oauthService.handleGithubCallback(code, state, getCookie(req, 'oauth_github'), req.user);
      res.clearCookie('oauth_github', { path: '/' });
      if (result.token) {
        setAuthCookies(res, result.token, result.user.id);
      }
      return res.redirect(result.redirectUrl);
    } catch (error) {
      if (error.redirectUrl) {
        return res.redirect(error.redirectUrl);
      }
      console.error('GitHub callback error:', error);
      res.redirect(`${process.env.FRONTEND_URL}/login?error=oauth_failed`);
    }
  },

  // Unlink GitHub account
  unlinkGithub: async (req, res) => {
    try {
      await oauthService.unlinkGithubAccount(req.user.id);
      res.status(200).json({ success: true, message: 'GitHub account unlinked successfully.' });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Unlink GitHub error:', error);
      res.status(500).json({ success: false, message: 'Error unlinking GitHub account.' });
    }
  },

  // Google OAuth initiation
  initiateGoogleOAuth: async (req, res) => {
    try {
      const mode = req.query.mode || 'login';
      const browserToken = randomBytes(32).toString('hex');
      const { authUrl } = oauthService.initiateGoogleOAuth(mode, browserToken, req.user, req.query.termsVersion === '2027-01' && req.query.age16Confirmed === 'true');
      res.set('Cache-Control', 'no-store');
      if (mode === 'login') {
        await recordAttempt('google', browserToken, 'pending', new Date(Date.now() + 10 * 60 * 1000));
      }
      res.cookie('oauth_google', browserToken, { ...authCookieOptions, maxAge: 10 * 60 * 1000 });
      res.status(200).json({ success: true, data: { authUrl } });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Google OAuth initiation error:', error);
      res.status(500).json({ success: false, message: 'Error initiating Google OAuth.' });
    }
  },

  // Google OAuth callback
  googleCallback: async (req, res) => {
    const browserToken = getCookie(req, 'oauth_google');
    try {
      const { code, state } = req.query;
      const result = await oauthService.handleGoogleCallback(code, state, browserToken, req.user);
      res.clearCookie('oauth_google', { path: '/' });
      if (result.token) {
        await recordAttempt('google', browserToken, result.isNewUser ? 'signup' : 'login');
        setAuthCookies(res, result.token, result.user.id);
      }
      return res.redirect(result.redirectUrl);
    } catch (error) {
      if (!error.redirectUrl?.includes('invalid_state')) await recordAttempt('google', browserToken, 'failed');
      if (error.redirectUrl) {
        return res.redirect(error.redirectUrl);
      }
      console.error('Google callback error:', error);
      res.redirect(`${process.env.FRONTEND_URL}/login?error=oauth_failed`);
    }
  },

  // Unlink Google account
  unlinkGoogle: async (req, res) => {
    try {
      await oauthService.unlinkGoogleAccount(req.user.id);
      res.status(200).json({ success: true, message: 'Google account unlinked successfully.' });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Unlink Google error:', error);
      res.status(500).json({ success: false, message: 'Error unlinking Google account.' });
    }
  },

  updateAvatarSource: async (req, res) => {
    try {
      const { source } = req.body;
      await oauthService.updateAvatarSource(req.user.id, source);
      const user = await userService.getUserProfile(req.user.id);
      res.status(200).json({
        success: true,
        message: 'Avatar source updated successfully.',
        data: { user }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Update avatar source error:', error);
      res.status(500).json({ success: false, message: 'Error updating avatar source.' });
    }
  },

  // Get OAuth configuration status
  getOAuthConfig: async (req, res) => {
    try {
      const config = oauthService.getOAuthConfig();
      res.status(200).json({ success: true, data: config });
    } catch (error) {
      console.error('Get OAuth config error:', error);
      res.status(500).json({ success: false, message: 'Error fetching OAuth configuration.' });
    }
  },

  logout: async (req, res) => {
    try {
      // Revoke all sessions, including copies of the browser's bearer token.
      await User.update({ sessionVersion: require('crypto').randomUUID() }, { where: { id: req.user.id } });
      clearAuthCookies(res);
      res.status(200).json({ success: true, message: 'Logged out successfully.' });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({ success: false, message: 'Error logging out.' });
    }
  },

  getContactPeople: async (req, res) => {
    try {
      const people = await userService.getContactPeople();
      res.status(200).json({ success: true, data: people });
    } catch (error) {
      console.error('Get contact people error:', error);
      res.status(500).json({ success: false, message: 'Error fetching contact profiles.' });
    }
  },

  // Get public user profile with visibility enforcement
  getPublicUserProfile: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const userId = parseInt(req.params.id, 10);
      const user = await userService.getPublicUserProfile(userId, req.user || null);
      await sendPublicProfile(res, user, req.user);
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get public user profile error:', error);
      res.status(500).json({ success: false, message: 'Error fetching public user profile.' });
    }
  },

  // Get public user profile by username with visibility enforcement
  getPublicUserProfileByUsername: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const { username } = req.params;
      const user = await userService.getPublicUserProfileByUsername(username, req.user || null);
      await sendPublicProfile(res, user, req.user);
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Get public user profile by username error:', error);
      res.status(500).json({ success: false, message: 'Error fetching public user profile.' });
    }
  },

  getProfileVoteShowcase: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { kind, page = '1' } = req.query;
    const pageNumber = typeof page === 'string' && /^\d+$/.test(page) ? Number(page) : NaN;
    return sendShowcaseResult(res, await profileVoteShowcase.getEditor(req.user.id, kind, pageNumber));
  },

  updateProfileVoteShowcase: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    return sendShowcaseResult(res, await profileVoteShowcase.updateEntries(req.user.id, req.body?.keys, req.body?.revision));
  },

  // Search users with visibility enforcement
  getDirectory: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const data = await getDirectory(req.query, req.user);
      return res.json({ success: true, data });
    } catch (error) {
      console.error('getDirectory error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching directory.' });
    }
  },

  searchUsers: async (req, res) => {
    try {
      const {
        search = '',
        page = 1,
        limit = 20,
        expertiseArea,
        locationId,
        domainId,
        professionId,
        specializationId,
        subspecializationId,
        expertiseTags,
        employmentType,
        serviceMode,
        serviceModes,
        availableForHire,
      } = req.query;

      // Build taxonomy query if at least domainId is provided
      const TAXONOMY_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
      let taxonomyQuery = null;
      if (domainId && TAXONOMY_ID_RE.test(domainId)) {
        taxonomyQuery = { domainId };
        if (professionId && TAXONOMY_ID_RE.test(professionId)) {
          taxonomyQuery.professionId = professionId;
        }
        if (specializationId && TAXONOMY_ID_RE.test(specializationId)) {
          taxonomyQuery.specializationId = specializationId;
        }
        if (subspecializationId && TAXONOMY_ID_RE.test(subspecializationId)) {
          taxonomyQuery.subspecializationId = subspecializationId;
        }
        if (expertiseTags) {
          const tags = (Array.isArray(expertiseTags) ? expertiseTags : [expertiseTags])
            .filter((t) => typeof t === 'string' && TAXONOMY_ID_RE.test(t));
          if (tags.length > 0) taxonomyQuery.expertiseTags = tags;
        }
      }

      const serviceModeValues = [
        ...(Array.isArray(serviceModes) ? serviceModes : serviceModes ? [serviceModes] : []),
        ...(Array.isArray(serviceMode) ? serviceMode : serviceMode ? [serviceMode] : []),
      ].filter((mode) => typeof mode === 'string' && VALID_SERVICE_MODES.has(mode));
      const hasEmploymentType = typeof employmentType === 'string' && VALID_EMPLOYMENT_TYPES.has(employmentType);
      const wantsAvailableForHire = ['true', '1', 'yes'].includes(String(availableForHire || '').toLowerCase());

      if (hasEmploymentType || serviceModeValues.length > 0 || wantsAvailableForHire) {
        taxonomyQuery = taxonomyQuery || {};
        if (hasEmploymentType) taxonomyQuery.employmentType = employmentType;
        if (serviceModeValues.length > 0) taxonomyQuery.serviceModes = [...new Set(serviceModeValues)];
        if (wantsAvailableForHire) taxonomyQuery.availableForHire = true;
      }

      const result = await userService.searchUsers(search, page, limit, expertiseArea, locationId, taxonomyQuery, req.user || null);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Search users error:', error);
      res.status(500).json({ success: false, message: 'Error searching users.' });
    }
  },

  // Get public user statistics (no authentication required)
  getPublicUserStats: async (req, res) => {
    try {
      const data = await userService.getPublicUserStats();
      res.status(200).json({ success: true, data });
    } catch (error) {
      console.error('Get public user stats error:', error);
      res.status(500).json({ success: false, message: 'Error fetching user statistics.' });
    }
  },

  // Delete or anonymize current user account
  deleteAccount: async (req, res) => {
    try {
      const { password, mode } = req.body;
      await userService.deleteUserAccount(req.user.id, password, mode);
      clearAuthCookies(res);
      res.status(200).json({
        success: true,
        message: mode === 'purge' ? 'Account permanently deleted.' : 'Account anonymized and deleted.'
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Delete account error:', error);
      res.status(500).json({ success: false, message: 'Error deleting account.' });
    }
  },

  refreshCsrf: async (req, res) => {
    try {
      ensureUserCsrfCookie(req, res, req.user.id);
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('CSRF refresh error:', error);
      return res.status(500).json({ success: false, message: 'Error refreshing CSRF token.' });
    }
  },

  // Verify or unverify a user (admin: anyone; moderator: only within scope)
  verifyUser: async (req, res) => {
    try {
      const targetId = parseInt(req.params.id, 10);
      const { isVerified } = req.body;
      const updatedUser = await userService.verifyUser(
        req.user.id,
        req.user.role,
        req.user.homeLocationId,
        targetId,
        isVerified
      );
      // Trigger badge evaluation so the verified badge is auto-awarded immediately
      badgeService.evaluate(targetId).catch(err => console.error('Badge evaluation error after verify:', err));
      return res.status(200).json({
        success: true,
        message: isVerified ? 'User verified successfully.' : 'User unverified successfully.',
        data: { user: updatedUser }
      });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Verify user error:', error);
      return res.status(500).json({ success: false, message: 'Error updating verification status.' });
    }
  },
  adminDeleteUser: async (req, res) => {
    try {
      const targetId = parseInt(req.params.id, 10);
      await userService.adminDeleteUser(req.user.id, req.user.role, targetId, req.user.username);
      res.status(200).json({ success: true, message: 'User deleted successfully.' });
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ success: false, message: error.message });
      }
      console.error('Admin delete user error:', error);
      res.status(500).json({ success: false, message: 'Error deleting user.' });
    }
  },

  // Check if a username is available (not taken by another user)
  checkUsernameAvailability: async (req, res) => {
    const { username } = req.query;
    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      return res.status(400).json({ success: false, message: 'Invalid username.' });
    }
    try {
      const available = await userService.isUsernameAvailable(username.trim(), req.user?.id);
      return res.status(200).json({ success: true, available });
    } catch (error) {
      console.error('Username availability check error:', error);
      return res.status(500).json({ success: false, message: 'Error checking username.' });
    }
  },

  // Upload and replace avatar for the authenticated user
  uploadAvatar: async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No file uploaded.' });
      }

      const mediaService = require('../services/mediaService');
      const result = await mediaService.uploadAvatarImage(req.file, req.user, { altText: 'Profile avatar' });
      if (!result.success) {
        return res.status(result.status).json({ success: false, message: result.message, quota: result.quota });
      }

      const avatarUrl = result.avatarUrl;
      const user = await User.findByPk(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }
      user.avatarUrl = avatarUrl;
      user.avatarUpdatedAt = new Date();
      // Activate the uploaded avatar as the current profile image
      user.avatar = avatarUrl;
      await user.save();
      return res.status(200).json({
        success: true,
        message: 'Avatar uploaded successfully.',
        data: { avatarUrl, avatarUpdatedAt: user.avatarUpdatedAt, media: result.media, quota: result.quota }
      });
    } catch (error) {
      console.error('Upload avatar error:', error.message);
      return res.status(500).json({ success: false, message: 'Error uploading avatar.' });
    }
  },

  // Get onboarding state for the current user
  getOnboarding: async (req, res) => {
    try {
      const user = await User.findByPk(req.user.id, {
        attributes: [
          'id',
          'onboardingGoal',
          'onboardingSecondaryGoals',
          'onboardingDismissed',
          'onboardingCompletedAt',
          'emailVerified',
          'firstNameNative',
          'lastNameNative',
          'bio',
          'avatar',
          'homeLocationId',
          'nationality',
        ],
      });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }
      res.status(200).json({ success: true, data: { onboarding: user } });
    } catch (error) {
      console.error('Get onboarding error:', error);
      res.status(500).json({ success: false, message: 'Error fetching onboarding state.' });
    }
  },

  // Update onboarding state for the current user
  updateOnboarding: async (req, res) => {
    const ALLOWED_GOALS = ['moderator', 'creator', 'independent', 'citizen'];
    try {
      const { goal, secondaryGoals, dismissed, completed } = req.body;

      if (goal !== undefined && goal !== null && !ALLOWED_GOALS.includes(goal)) {
        return res.status(422).json({ success: false, message: 'Invalid onboarding goal.' });
      }

      if (secondaryGoals !== undefined && !Array.isArray(secondaryGoals)) {
        return res.status(422).json({ success: false, message: 'secondaryGoals must be an array.' });
      }

      if (secondaryGoals !== undefined) {
        for (const g of secondaryGoals) {
          if (!ALLOWED_GOALS.includes(g)) {
            return res.status(422).json({ success: false, message: `Invalid secondary goal: ${g}` });
          }
        }
      }

      const user = await User.findByPk(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      if (goal !== undefined) user.onboardingGoal = goal || null;
      if (secondaryGoals !== undefined) user.onboardingSecondaryGoals = secondaryGoals;
      if (dismissed !== undefined) user.onboardingDismissed = Boolean(dismissed);
      if (completed === true && !user.onboardingCompletedAt) {
        user.onboardingCompletedAt = new Date();
      } else if (completed === false) {
        user.onboardingCompletedAt = null;
      }

      await user.save();

      res.status(200).json({
        success: true,
        message: 'Onboarding state updated.',
        data: {
          onboarding: {
            onboardingGoal: user.onboardingGoal,
            onboardingSecondaryGoals: user.onboardingSecondaryGoals,
            onboardingDismissed: user.onboardingDismissed,
            onboardingCompletedAt: user.onboardingCompletedAt,
          },
        },
      });
    } catch (error) {
      console.error('Update onboarding error:', error);
      res.status(500).json({ success: false, message: 'Error updating onboarding state.' });
    }
  },

  // Get creator contribution summary for the current authenticated user
  // Returns boolean/count data — no sensitive content exposed
  getContributionSummary: async (req, res) => {
    try {
      const userId = req.user.id;

      const [articleCount, pollCount, suggestionCount] = await Promise.all([
        Article.count({ where: { authorId: userId } }),
        Poll.count({ where: { creatorId: userId } }),
        Suggestion.count({ where: { authorId: userId } }),
      ]);

      const totalCount = articleCount + pollCount + suggestionCount;

      res.status(200).json({
        success: true,
        data: {
          summary: {
            hasContributed: totalCount > 0,
            totalCount,
            articleCount,
            pollCount,
            suggestionCount,
          },
        },
      });
    } catch (error) {
      console.error('Get contribution summary error:', error);
      res.status(500).json({ success: false, message: 'Error fetching contribution summary.' });
    }
  },

  /**
   * GET /api/auth/my-contributions
   * Returns the current user's own articles, polls, and suggestions.
   * Supports ?type (articles|polls|suggestions|all), ?status, ?page, ?limit (max 50).
   * Scoped strictly to req.user.id — never accepts a userId param.
   */
  getMyContributions: async (req, res) => {
    try {
      const userId = req.user.id;
      const { type: contributionType = 'all', status, page = '1', limit = '20' } = req.query;

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
      const offset = (pageNum - 1) * limitNum;

      const VALID_TYPES = ['all', 'articles', 'polls', 'suggestions'];
      if (!VALID_TYPES.includes(contributionType)) {
        return res.status(400).json({ success: false, message: 'Invalid type parameter.' });
      }

      const result = {};

      if (contributionType === 'all' || contributionType === 'articles') {
        const artWhere = { authorId: userId };
        if (status) artWhere.status = status;
        const { count, rows } = await Article.findAndCountAll({
          where: artWhere,
          attributes: ['id', 'title', 'type', 'status', 'createdAt', 'updatedAt'],
          order: [['updatedAt', 'DESC']],
          limit: contributionType === 'all' ? 10 : limitNum,
          offset: contributionType === 'all' ? 0 : offset,
        });
        result.articles = {
          items: rows,
          total: count,
          ...(contributionType !== 'all' && { page: pageNum, limit: limitNum }),
        };
      }

      if (contributionType === 'all' || contributionType === 'polls') {
        const pollWhere = { creatorId: userId };
        if (status) pollWhere.status = status;
        const { count, rows } = await Poll.findAndCountAll({
          where: pollWhere,
          attributes: ['id', 'title', 'status', 'visibility', 'createdAt', 'updatedAt'],
          order: [['updatedAt', 'DESC']],
          limit: contributionType === 'all' ? 10 : limitNum,
          offset: contributionType === 'all' ? 0 : offset,
        });
        result.polls = {
          items: rows,
          total: count,
          ...(contributionType !== 'all' && { page: pageNum, limit: limitNum }),
        };
      }

      if (contributionType === 'all' || contributionType === 'suggestions') {
        const sugWhere = { authorId: userId };
        if (status) sugWhere.status = status;
        const { count, rows } = await Suggestion.findAndCountAll({
          where: sugWhere,
          attributes: ['id', 'title', 'status', 'visibility', 'createdAt', 'updatedAt'],
          order: [['updatedAt', 'DESC']],
          limit: contributionType === 'all' ? 10 : limitNum,
          offset: contributionType === 'all' ? 0 : offset,
        });
        result.suggestions = {
          items: rows,
          total: count,
          ...(contributionType !== 'all' && { page: pageNum, limit: limitNum }),
        };
      }

      return res.json({ success: true, data: result });
    } catch (error) {
      console.error('Get my contributions error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching contributions.' });
    }
  },

  /**
   * GET /api/auth/profile-readiness
   * Privacy-conscious readiness summary for the current authenticated user.
   * Shows only metrics computable from current data. Never exposes other users' data.
   */
  getProfileReadiness: async (req, res) => {
    try {
      const userId = req.user.id;

      const user = await User.findByPk(userId, {
        attributes: [
          'id', 'role', 'emailVerified', 'firstNameNative', 'lastNameNative',
          'bio', 'avatar', 'homeLocationId', 'nationality', 'profileVisibility',
          'claimStatus', 'slug', 'onboardingGoal',
        ],
      });

      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      // Profile completeness fields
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
      const completenessPercent = Math.round((completedCount / totalFields) * 100);

      // Follower / following counts
      const [followerCount, followingCount] = await Promise.all([
        Follow.count({ where: { followingId: userId } }),
        Follow.count({ where: { followerId: userId } }),
      ]);

      // Candidate registrations summary (own registrations only)
      const candidateRegistrations = await CandidateRegistration.findAll({
        where: { userId },
        attributes: ['id', 'status', 'positionType', 'createdAt'],
        order: [['createdAt', 'DESC']],
        limit: 5,
      });

      const profilePublicUrl = user.slug ? `/users/${user.slug}` : null;
      const isDiscoverable = user.profileVisibility !== 'hidden';

      return res.json({
        success: true,
        data: {
          readiness: {
            fields,
            completedCount,
            totalFields,
            completenessPercent,
            isDiscoverable,
            profileVisibility: user.profileVisibility,
            profilePublicUrl,
            followerCount,
            followingCount,
            candidateRegistrations: candidateRegistrations.map((r) => ({
              id: r.id,
              status: r.status,
              positionType: r.positionType,
              createdAt: r.createdAt,
            })),
            hasCandidateRegistration: candidateRegistrations.length > 0,
            hasApprovedRegistration: candidateRegistrations.some((r) => r.status === 'approved'),
          },
        },
      });
    } catch (error) {
      console.error('Get profile readiness error:', error);
      return res.status(500).json({ success: false, message: 'Error fetching profile readiness.' });
    }
  },
};

module.exports = authController;
