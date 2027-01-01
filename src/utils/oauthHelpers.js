const crypto = require('crypto');

/**
 * OAuth state management for CSRF protection
 */
const oauthStates = new Map();

// Clean up expired states every 10 minutes
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [state, data] of oauthStates.entries()) {
    if (now > data.expiresAt) {
      oauthStates.delete(state);
    }
  }
}, 10 * 60 * 1000);

// Allow cleanup to not prevent process exit
if (cleanupInterval.unref) {
  cleanupInterval.unref();
}

/**
 * Generate a secure random state token
 */
function generateState(provider, mode, browserToken, user, signupConfirmed = false) {
  if (!['github', 'google'].includes(provider) || !['login', 'link'].includes(mode) || !browserToken) {
    throw Object.assign(new Error('Invalid OAuth request.'), { status: 400 });
  }
  if (mode === 'link' && (!user?.id || !user.sessionVersion)) {
    throw Object.assign(new Error('Sign in before linking an account.'), { status: 401 });
  }
  const state = crypto.randomBytes(32).toString('hex');
  oauthStates.set(state, {
    provider, mode, browserToken, signupConfirmed, expiresAt: Date.now() + 10 * 60 * 1000,
    ...(mode === 'link' && { userId: user.id, sessionVersion: user.sessionVersion }),
  });
  return state;
}

function validateState(state, provider, browserToken, user) {
  const data = oauthStates.get(state);
  if (!data || provider !== data.provider || browserToken !== data.browserToken) return null;
  oauthStates.delete(state);
  if (Date.now() >= data.expiresAt) return null;
  if (data.mode === 'link' && (user?.id !== data.userId || user.sessionVersion !== data.sessionVersion)) return null;
  return data;
}

/**
 * Check if OAuth provider is configured
 */
function isOAuthConfigured(provider) {
  switch (provider) {
    case 'github':
      return !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
    case 'google':
      return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    case 'facebook':
      return !!(process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET);
    default:
      return false;
  }
}

module.exports = {
  generateState,
  validateState,
  isOAuthConfigured
};
