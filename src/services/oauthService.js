const axios = require('axios');
const { User } = require('../models');
const { generateState, validateState, isOAuthConfigured } = require('../utils/oauthHelpers');
const { encryptToken } = require('../utils/encryption');
const { generateToken, generateSignupUsername, findUserByEmail, createRegisteredUser } = require('./authService');
const { normalizeEmail } = require('../utils/validators');
require('dotenv').config();

class OAuthRedirectError extends Error {
  constructor(redirectUrl) {
    super('OAuth redirect');
    this.redirectUrl = redirectUrl;
    this.name = 'OAuthRedirectError';
  }
}

async function getOAuthSignupEmail(frontendUrl, address) {
  const email = normalizeEmail(address).value;
  if (!email) throw new OAuthRedirectError(`${frontendUrl}/login?error=oauth_email_unverified`);

  // Existing accounts connect new providers explicitly from profile settings.
  if (await findUserByEmail(email)) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=oauth_link_required`);
  }
  return email;
}

async function linkProvider(provider, providerId, avatar, accessToken, state, frontendUrl) {
  const account = await User.findByPk(state.userId, { attributes: ['id', 'avatar', 'disabledAt', 'sessionVersion'] });
  const denied = () => new OAuthRedirectError(`${frontendUrl}/profile?error=unauthorized`);
  if (!account || account.disabledAt || account.sessionVersion !== state.sessionVersion) throw denied();
  const idField = `${provider}Id`;
  const existing = await User.findOne({ where: { [idField]: String(providerId) }, attributes: ['id'] });
  if (existing && existing.id !== account.id) {
    throw new OAuthRedirectError(`${frontendUrl}/profile?error=${provider}_already_linked`);
  }
  // The account could have signed out or changed credentials during the provider exchange.
  const [linked] = await User.update({
    [idField]: String(providerId),
    [`${provider}AccessToken`]: encryptToken(accessToken),
    [`${provider}Avatar`]: avatar || null,
    ...(!account.avatar && avatar && { avatar }),
  }, { where: { id: account.id, sessionVersion: state.sessionVersion, disabledAt: null } });
  if (!linked) throw denied();
  return { redirectUrl: `${frontendUrl}/profile?success=${provider}_linked` };
}

function initiateGithubOAuth(mode, browserToken, user, signupConfirmed) {
  if (!isOAuthConfigured('github')) {
    const err = new Error('GitHub OAuth is not configured.');
    err.status = 503;
    throw err;
  }

  const state = generateState('github', mode, browserToken, user, signupConfirmed);
  const clientId = process.env.GITHUB_CLIENT_ID;
  const redirectUri = process.env.GITHUB_CALLBACK_URL;
  const authUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=user:email`;

  return { authUrl };
}

async function handleGithubCallback(code, state, browserToken, viewer) {
  const frontendUrl = process.env.FRONTEND_URL;
  if (!code || !state) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=missing_params`);
  }

  const stateData = validateState(state, 'github', browserToken, viewer);
  if (!stateData) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=invalid_state`);
  }

  const tokenResponse = await axios.post(
    'https://github.com/login/oauth/access_token',
    {
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: process.env.GITHUB_CALLBACK_URL
    },
    { headers: { Accept: 'application/json' } }
  );

  const accessToken = tokenResponse.data.access_token;
  if (!accessToken) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=token_exchange_failed`);
  }

  const userResponse = await axios.get('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const githubUser = userResponse.data;

  if (stateData.mode === 'link') {
    return linkProvider('github', githubUser.id, githubUser.avatar_url, accessToken, stateData, frontendUrl);
  } else {
    let user = await User.findOne({
      where: { githubId: githubUser.id.toString() }
    });
    let isNewUser = false;

    if (user?.disabledAt) throw new OAuthRedirectError(`${frontendUrl}/login?error=unauthorized`);
    if (user) {
      user.githubAccessToken = encryptToken(accessToken);
      user.githubAvatar = githubUser.avatar_url || null;
      if (githubUser.avatar_url) {
        user.avatar = githubUser.avatar_url;
      }
      await user.save();
    } else {
      const emailsResponse = await axios.get('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const primaryAddress = emailsResponse.data.find((address) => address.primary && address.verified === true);
      const email = await getOAuthSignupEmail(frontendUrl, primaryAddress?.email);
      const nameParts = (githubUser.name || '').split(' ');

      if (!stateData.signupConfirmed) throw new OAuthRedirectError(frontendUrl + '/register');
      user = await createRegisteredUser({
        username: generateSignupUsername(),
        email,
        githubId: githubUser.id.toString(),
        githubAccessToken: encryptToken(accessToken),
        githubAvatar: githubUser.avatar_url || null,
        firstNameNative: nameParts[0] || githubUser.login,
        lastNameNative: nameParts.slice(1).join(' ') || '',
        avatar: githubUser.avatar_url,
        role: 'viewer',
        emailVerified: true
      });
      isNewUser = true;
    }

    const token = generateToken(user);
    const oauthParam = isNewUser ? 'oauth=1&new=1' : 'oauth=1';
    return { redirectUrl: `${frontendUrl}/login?${oauthParam}`, user, token };
  }
}

async function unlinkGithubAccount(userId) {
  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  if (!user.githubId) {
    const err = new Error('GitHub account is not linked.');
    err.status = 400;
    throw err;
  }

  if (!user.password) {
    const err = new Error('Cannot unlink GitHub. Please set a password first.');
    err.status = 400;
    throw err;
  }

  user.githubId = null;
  user.githubAccessToken = null;
  await user.save();
}

function initiateGoogleOAuth(mode, browserToken, user, signupConfirmed) {
  if (!isOAuthConfigured('google')) {
    const err = new Error('Google OAuth is not configured.');
    err.status = 503;
    throw err;
  }

  const state = generateState('google', mode, browserToken, user, signupConfirmed);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_CALLBACK_URL;
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&response_type=code&scope=email profile`;

  return { authUrl };
}

async function handleGoogleCallback(code, state, browserToken, viewer) {
  const frontendUrl = process.env.FRONTEND_URL;
  if (!code || !state) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=missing_params`);
  }

  const stateData = validateState(state, 'google', browserToken, viewer);
  if (!stateData) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=invalid_state`);
  }

  const tokenResponse = await axios.post(
    'https://oauth2.googleapis.com/token',
    new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      code,
      redirect_uri: process.env.GOOGLE_CALLBACK_URL,
      grant_type: 'authorization_code'
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  const accessToken = tokenResponse.data.access_token;
  if (!accessToken) {
    throw new OAuthRedirectError(`${frontendUrl}/login?error=token_exchange_failed`);
  }

  const userResponse = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const googleUser = userResponse.data;

  if (stateData.mode === 'link') {
    return linkProvider('google', googleUser.id, googleUser.picture, accessToken, stateData, frontendUrl);
  } else {
    let user = await User.findOne({
      where: { googleId: googleUser.id.toString() }
    });
    let isNewUser = false;

    if (user?.disabledAt) throw new OAuthRedirectError(`${frontendUrl}/login?error=unauthorized`);
    if (user) {
      user.googleAccessToken = encryptToken(accessToken);
      user.googleAvatar = googleUser.picture || null;
      if (googleUser.picture) {
        user.avatar = googleUser.picture;
      }
      await user.save();
    } else {
      const email = await getOAuthSignupEmail(frontendUrl, googleUser.verified_email === true ? googleUser.email : null);
      const nameParts = (googleUser.name || '').split(' ');

      if (!stateData.signupConfirmed) throw new OAuthRedirectError(frontendUrl + '/register');
      user = await createRegisteredUser({
        username: generateSignupUsername(),
        email,
        googleId: googleUser.id.toString(),
        googleAccessToken: encryptToken(accessToken),
        googleAvatar: googleUser.picture || null,
        firstNameNative: googleUser.given_name || nameParts[0] || '',
        lastNameNative: googleUser.family_name || nameParts.slice(1).join(' ') || '',
        avatar: googleUser.picture,
        role: 'viewer',
        emailVerified: true
      });
      isNewUser = true;
    }

    const token = generateToken(user);
    const oauthParam = isNewUser ? 'oauth=1&new=1' : 'oauth=1';
    return { redirectUrl: `${frontendUrl}/login?${oauthParam}`, user, token, isNewUser };
  }
}

async function unlinkGoogleAccount(userId) {
  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  if (!user.googleId) {
    const err = new Error('Google account is not linked.');
    err.status = 400;
    throw err;
  }

  if (!user.password && !user.githubId) {
    const err = new Error('Cannot unlink Google. Please set a password or link another account first.');
    err.status = 400;
    throw err;
  }

  user.googleId = null;
  user.googleAccessToken = null;
  await user.save();
}

async function updateAvatarSource(userId, source) {
  const normalizedSource = typeof source === 'string' ? source.trim().toLowerCase() : '';
  if (!['github', 'google', 'upload'].includes(normalizedSource)) {
    const err = new Error('Invalid avatar source.');
    err.status = 400;
    throw err;
  }

  const user = await User.findByPk(userId);
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }

  if (normalizedSource === 'github' && !user.githubId) {
    const err = new Error('GitHub account is not linked.');
    err.status = 400;
    throw err;
  }

  if (normalizedSource === 'google' && !user.googleId) {
    const err = new Error('Google account is not linked.');
    err.status = 400;
    throw err;
  }

  if (normalizedSource === 'upload' && !user.avatarUrl) {
    const err = new Error('No uploaded avatar found.');
    err.status = 400;
    throw err;
  }

  let selectedAvatar;
  if (normalizedSource === 'github') selectedAvatar = user.githubAvatar;
  else if (normalizedSource === 'google') selectedAvatar = user.googleAvatar;
  else selectedAvatar = user.avatarUrl;

  if (!selectedAvatar) {
    const err = new Error('Selected avatar source does not have an avatar.');
    err.status = 400;
    throw err;
  }

  user.avatar = selectedAvatar;
  await user.save();

  return user;
}

function getOAuthConfig() {
  return {
    github: isOAuthConfigured('github'),
    google: isOAuthConfigured('google'),
    facebook: isOAuthConfigured('facebook')
  };
}

module.exports = {
  OAuthRedirectError,
  initiateGithubOAuth,
  handleGithubCallback,
  unlinkGithubAccount,
  initiateGoogleOAuth,
  handleGoogleCallback,
  unlinkGoogleAccount,
  updateAvatarSource,
  getOAuthConfig
};
