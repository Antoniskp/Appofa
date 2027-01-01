const { getSignInStats } = require('../src/services/signInStats');
const request = require('supertest');
const axios = require('axios');
const { sequelize, User } = require('../src/models');
const { generateState, validateState, isOAuthConfigured } = require('../src/utils/oauthHelpers');
const { handleGithubCallback, handleGoogleCallback } = require('../src/services/oauthService');

// Create a test app instance
const express = require('express');
const cors = require('cors');
const authRoutes = require('../src/routes/authRoutes');

const { corsOptions } = require('../src/config/securityHeaders');

const app = express();
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);

describe('OAuth Integration Tests', () => {
  let testUser;
  let testToken;

  const csrfHeaderFor = (token) => ({
    Cookie: [`csrf_token=${token}`],
    'x-csrf-token': token
  });

  const setCsrfToken = (token, userId) => {
    const { storeCsrfToken } = require('../src/utils/csrf');
    storeCsrfToken(token, userId);
  };

  beforeAll(async () => {
    // Connect to test database and sync models
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    // Create a test user
    testUser = await User.create({
      username: 'oauthtest',
      email: 'oauth@test.com',
      password: 'test123',
      role: 'viewer',
      firstNameNative: 'OAuth',
      lastNameNative: 'Test'
    });

    // Login to get token
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'oauth@test.com',
        password: 'test123'
      });

    const authCookie = loginResponse.headers['set-cookie'].find((cookie) => cookie.startsWith('auth_token='));
    testToken = authCookie.split(';')[0].replace('auth_token=', '');
  });

  afterAll(async () => {
    await sequelize.close();
  });

  describe('OAuth signup and account linking', () => {
    beforeEach(() => {
      jest.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'test-access-token' } });
    });

    afterEach(() => jest.restoreAllMocks());

    test.each(['google', 'github'])('%s callbacks require the initiating browser and are single use', async provider => {
      const prefix = provider.toUpperCase();
      const previous = process.env;
      process.env = { ...previous, [prefix + '_CLIENT_ID']: 'fixture', [prefix + '_CLIENT_SECRET']: 'fixture' };
      try {
        const path = '/api/auth/' + provider;
        const browser = request.agent(app);
        const start = await browser.get(path).expect(200);
        const cookie = start.headers['set-cookie'].find(value => value.startsWith('oauth_' + provider + '='));
        expect(cookie).toMatch(/HttpOnly/);
        expect(cookie).toMatch(/SameSite=Lax/);
        const state = new URL(start.body.data.authUrl).searchParams.get('state');
        const callback = path + '/callback?code=example&state=' + state;
        const rejected = await request(app).get(callback).expect(302);
        expect(rejected.headers.location).toContain('error=invalid_state');
        expect(axios.post).not.toHaveBeenCalled();
        const account = await User.create({ username: provider + '-existing', [provider + 'Id']: 'fixture-id' });
        jest.spyOn(axios, 'get').mockResolvedValue({ data: { id: 'fixture-id' } });
        const success = await browser.get(callback).expect(302);
        expect(success.headers.location).toContain('oauth=1');
        expect(success.headers['set-cookie'].some(value => value.startsWith('auth_token='))).toBe(true);
        const replay = await request(app).get(callback).set('Cookie', cookie.split(';')[0]).expect(302);
        expect(replay.headers.location).toContain('error=invalid_state');
        expect(axios.post).toHaveBeenCalledTimes(1);
        if (provider === 'google') {
          expect((await getSignInStats()).google).toEqual({
            started: 1, pending: 0, completed: 1, newAccounts: 0, expired: 0, failed: 0,
          });
        }
        await account.destroy();
      } finally { process.env = previous; }
    });

    test('Google creates distinct handles for verified addresses with the same prefix', async () => {
      const userInfo = jest.spyOn(axios, 'get');
      userInfo.mockResolvedValueOnce({ data: { id: 'alex-1', email: 'Alex@first.example', verified_email: true } });
      userInfo.mockResolvedValueOnce({ data: { id: 'alex-2', email: 'alex@second.example', verified_email: true } });
      const first = await handleGoogleCallback('provider-code', generateState('google', 'login', 'browser', null, true), 'browser');
      const second = await handleGoogleCallback('provider-code', generateState('google', 'login', 'browser', null, true), 'browser');
      expect(first.user.email).toBe('alex@first.example');
      expect(first.user.username).toMatch(/^citizen-/);
      expect(second.user.username).toMatch(/^citizen-/);
      expect(second.user.username).not.toBe(first.user.username);
    });

    test('Google requires an existing account to connect a provider from its profile', async () => {
      jest.spyOn(axios, 'get').mockResolvedValue({ data: { id: 'google-connect', email: 'OAUTH@test.com', verified_email: true } });
      await expect(handleGoogleCallback('provider-code', generateState('google', 'login', 'browser', null, true), 'browser')).rejects.toMatchObject({
        redirectUrl: expect.stringContaining('error=oauth_link_required'),
      });
      await expect(handleGoogleCallback('provider-code', generateState('google', 'link', 'browser', testUser), 'browser', testUser)).resolves.toMatchObject({
        redirectUrl: expect.stringContaining('success=google_linked'),
      });
      const result = await handleGoogleCallback('provider-code', generateState('google', 'login', 'browser', null, true), 'browser');
      expect(result.user.id).toBe(testUser.id);
      await User.update({ googleId: null, googleAccessToken: null }, { where: { id: testUser.id } });
    });

    test('GitHub signup requires a verified primary address', async () => {
      jest.spyOn(axios, 'get')
        .mockResolvedValueOnce({ data: { id: 12345, login: 'test-user', email: 'github@example.com' } })
        .mockResolvedValueOnce({ data: [{ email: 'github@example.com', primary: true, verified: false }] });
      await expect(handleGithubCallback('provider-code', generateState('github', 'login', 'browser', null, true), 'browser')).rejects.toMatchObject({
        redirectUrl: expect.stringContaining('error=oauth_email_unverified'),
      });
      expect(await User.count({ where: { githubId: '12345' } })).toBe(0);
    });
  });

  describe('OAuth Helper Functions', () => {
    test('should generate and validate state token', () => {
      const state = generateState('google', 'link', 'browser', testUser);
      expect(state).toBeDefined();
      expect(typeof state).toBe('string');
      expect(state.length).toBeGreaterThan(0);

      const validatedData = validateState(state, 'google', 'browser', testUser);
      expect(validatedData).toBeDefined();
      expect(validatedData.userId).toBe(testUser.id);
      expect(validatedData.mode).toBe('link');
    });

    test('should invalidate expired or consumed state token', () => {
      const state = generateState('google', 'login', 'browser', null, true);
      
      // First validation should succeed
      const firstValidation = validateState(state, 'google', 'browser', testUser);
      expect(firstValidation).toBeDefined();

      // Second validation should fail (already consumed)
      const secondValidation = validateState(state, 'google', 'browser', testUser);
      expect(secondValidation).toBeNull();
    });

    test('rejects a different provider, browser, or expired transaction', () => {
      const state = generateState('github', 'login', 'first');
      expect(validateState(state, 'google', 'first')).toBeNull();
      expect(validateState(state, 'github', 'second')).toBeNull();
      expect(validateState(state, 'github')).toBeNull();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000);
      try {
        expect(validateState(state, 'github', 'first')).toBeNull();
      } finally {
        clock.mockRestore();
      }
    });

    test('requires the same active account and session when linking', () => {
      for (const viewer of [null, { id: testUser.id + 1 }, { id: testUser.id, sessionVersion: 'changed' }]) {
        const state = generateState('github', 'link', 'browser', testUser);
        expect(validateState(state, 'github', 'browser', viewer)).toBeNull();
      }
    });

    test('should return null for invalid state token', () => {
      const invalidState = 'invalid-state-token';
      const validatedData = validateState(invalidState);
      expect(validatedData).toBeNull();
    });

    test('should check OAuth configuration status', () => {
      // GitHub should be false if env vars not set in test
      const githubConfigured = isOAuthConfigured('github');
      expect(typeof githubConfigured).toBe('boolean');

      // Unknown provider should be false
      const unknownConfigured = isOAuthConfigured('unknown');
      expect(unknownConfigured).toBe(false);
    });
  });

  describe('OAuth API Endpoints', () => {
    test('should get OAuth configuration status', async () => {
      const response = await request(app)
        .get('/api/auth/oauth/config');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('github');
      expect(response.body.data).toHaveProperty('google');
      expect(response.body.data).toHaveProperty('facebook');
    });

    test('should initiate GitHub OAuth flow', async () => {
      // This will fail if GitHub OAuth is not configured
      const response = await request(app)
        .get('/api/auth/github?mode=login');

      // Should return either authUrl or error about not configured
      if (response.status === 200) {
        expect(response.body.success).toBe(true);
        expect(response.body.data.authUrl).toBeDefined();
        expect(response.body.data.authUrl).toContain('github.com');
      } else {
        expect(response.status).toBe(503);
        expect(response.body.success).toBe(false);
      }
    });

    test('should initiate GitHub OAuth flow in link mode with authentication', async () => {
      // Test with authentication token for link mode
      const response = await request(app)
        .get('/api/auth/github?mode=link')
        .set('Authorization', `Bearer ${testToken}`);

      // Should return either authUrl or error about not configured
      if (response.status === 200) {
        expect(response.body.success).toBe(true);
        expect(response.body.data.authUrl).toBeDefined();
        expect(response.body.data.authUrl).toContain('github.com');
      } else {
        expect(response.status).toBe(503);
        expect(response.body.success).toBe(false);
      }
    });

    test('requires a current session before starting account linking', async () => {
      const response = await request(app).get('/api/auth/github?mode=link');
      expect([401, 503]).toContain(response.status);
      expect(response.body.success).toBe(false);
    });

    test('should initiate Google OAuth flow', async () => {
      // This will fail if Google OAuth is not configured
      const response = await request(app)
        .get('/api/auth/google?mode=login');

      // Should return either authUrl or error about not configured
      if (response.status === 200) {
        expect(response.body.success).toBe(true);
        expect(response.body.data.authUrl).toBeDefined();
        expect(response.body.data.authUrl).toContain('google.com');
      } else {
        expect(response.status).toBe(503);
        expect(response.body.success).toBe(false);
      }
    });

    test('should initiate Google OAuth flow in link mode with authentication', async () => {
      // Test with authentication token for link mode
      const response = await request(app)
        .get('/api/auth/google?mode=link')
        .set('Authorization', `Bearer ${testToken}`);

      // Should return either authUrl or error about not configured
      if (response.status === 200) {
        expect(response.body.success).toBe(true);
        expect(response.body.data.authUrl).toBeDefined();
        expect(response.body.data.authUrl).toContain('google.com');
      } else {
        expect(response.status).toBe(503);
        expect(response.body.success).toBe(false);
      }
    });

    test('should handle unlinking Google when not linked', async () => {
      const csrfToken = 'csrf-google-unlink';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .delete('/api/auth/google/unlink')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Google account is not linked.');
    });

    test('should handle unlinking GitHub when not linked', async () => {
      const csrfToken = 'csrf-oauth-unlink';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .delete('/api/auth/github/unlink')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not linked');
    });

    test('should switch active avatar to selected source', async () => {
      await testUser.update({
        githubId: '12345678',
        githubAvatar: 'https://avatars.githubusercontent.com/u/12345678',
        googleId: '87654321',
        googleAvatar: 'https://lh3.googleusercontent.com/avatar.png',
        avatar: 'https://lh3.googleusercontent.com/avatar.png',
      });

      const csrfToken = 'csrf-avatar-source-switch';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .put('/api/auth/avatar-source')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ source: 'github' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.avatar).toBe('https://avatars.githubusercontent.com/u/12345678');

      await testUser.reload();
      expect(testUser.avatar).toBe('https://avatars.githubusercontent.com/u/12345678');
    });

    test('should switch active avatar to uploaded source', async () => {
      await testUser.update({
        avatarUrl: '/uploads/profiles/1.webp',
        avatar: 'https://avatars.githubusercontent.com/u/12345678',
      });

      const csrfToken = 'csrf-avatar-source-upload';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .put('/api/auth/avatar-source')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ source: 'upload' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.avatar).toBe('/uploads/profiles/1.webp');

      await testUser.reload();
      expect(testUser.avatar).toBe('/uploads/profiles/1.webp');
    });

    test('should reject upload source when no uploaded avatar exists', async () => {
      await testUser.update({ avatarUrl: null });

      const csrfToken = 'csrf-avatar-source-upload-missing';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .put('/api/auth/avatar-source')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ source: 'upload' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should reject invalid avatar source', async () => {
      const csrfToken = 'csrf-avatar-source-invalid';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .put('/api/auth/avatar-source')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ source: 'invalid' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid avatar source.');
    });

    test('should require authentication for unlinking', async () => {
      const response = await request(app)
        .delete('/api/auth/github/unlink');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GitHub Account Linking', () => {
    test('should link GitHub account to user', async () => {
      // Simulate GitHub account linking
      await testUser.update({
        githubId: '12345678',
        githubAccessToken: 'test-token',
        avatar: 'https://github.com/avatar.png'
      });

      await testUser.reload();
      expect(testUser.githubId).toBe('12345678');
      expect(testUser.avatar).toBe('https://github.com/avatar.png');
    });

    test('should unlink GitHub account if password exists', async () => {
      // Ensure user has GitHub linked
      await testUser.update({
        githubId: '12345678',
        githubAccessToken: 'test-token'
      });

      const csrfToken = 'csrf-oauth-unlink-success';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .delete('/api/auth/github/unlink')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      await testUser.reload();
      expect(testUser.githubId).toBeNull();
      expect(testUser.githubAccessToken).toBeNull();
    });

    test('should prevent unlinking if no password set', async () => {
      // Create a user without password (OAuth-only)
      const oauthOnlyUser = await User.create({
        username: 'githubonly',
        email: 'githubonly@test.com',
        password: null,
        githubId: '87654321',
        githubAccessToken: 'oauth-token',
        role: 'viewer'
      });

      // Login would normally not work for OAuth-only users,
      // but for testing we'll create a token manually
      const jwt = require('jsonwebtoken');
      const oauthToken = jwt.sign(
        { 
          id: oauthOnlyUser.id, 
          username: oauthOnlyUser.username, 
          email: oauthOnlyUser.email,
          role: oauthOnlyUser.role 
        },
        process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
        { expiresIn: '24h' }
      );

      const csrfToken = 'csrf-oauth-unlink-no-password';
      setCsrfToken(csrfToken, oauthOnlyUser.id);
      const response = await request(app)
        .delete('/api/auth/github/unlink')
        .set('Authorization', `Bearer ${oauthToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('set a password');
    });
  });

  describe('Google Account Linking', () => {
    test('should link Google account to user', async () => {
      // Simulate Google account linking
      await testUser.update({
        googleId: '87654321',
        googleAccessToken: 'test-google-token',
        avatar: 'https://lh3.googleusercontent.com/avatar.png'
      });

      await testUser.reload();
      expect(testUser.googleId).toBe('87654321');
      expect(testUser.avatar).toBe('https://lh3.googleusercontent.com/avatar.png');
    });

    test('should unlink Google account if password exists', async () => {
      // Ensure user has Google linked
      await testUser.update({
        googleId: '87654321',
        googleAccessToken: 'test-google-token'
      });

      const csrfToken = 'csrf-google-unlink-success';
      setCsrfToken(csrfToken, testUser.id);
      const response = await request(app)
        .delete('/api/auth/google/unlink')
        .set('Authorization', `Bearer ${testToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      await testUser.reload();
      expect(testUser.googleId).toBeNull();
      expect(testUser.googleAccessToken).toBeNull();
    });

    test('should prevent unlinking Google if no password and no other OAuth', async () => {
      // Create a user without password (Google-only)
      const googleOnlyUser = await User.create({
        username: 'googleonly',
        email: 'googleonly@test.com',
        password: null,
        googleId: '11223344',
        googleAccessToken: 'google-oauth-token',
        role: 'viewer'
      });

      const jwt = require('jsonwebtoken');
      const googleToken = jwt.sign(
        { 
          id: googleOnlyUser.id, 
          username: googleOnlyUser.username, 
          email: googleOnlyUser.email,
          role: googleOnlyUser.role 
        },
        process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
        { expiresIn: '24h' }
      );

      const csrfToken = 'csrf-google-unlink-no-password';
      setCsrfToken(csrfToken, googleOnlyUser.id);
      const response = await request(app)
        .delete('/api/auth/google/unlink')
        .set('Authorization', `Bearer ${googleToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('set a password');
    });

    test('should allow unlinking Google if GitHub is linked', async () => {
      // Create a user with both Google and GitHub linked
      const multiOAuthUser = await User.create({
        username: 'multioauth',
        email: 'multioauth@test.com',
        password: null,
        googleId: '55667788',
        googleAccessToken: 'google-token',
        githubId: '99887766',
        githubAccessToken: 'github-token',
        role: 'viewer'
      });

      const jwt = require('jsonwebtoken');
      const multiToken = jwt.sign(
        { 
          id: multiOAuthUser.id, 
          username: multiOAuthUser.username, 
          email: multiOAuthUser.email,
          role: multiOAuthUser.role 
        },
        process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
        { expiresIn: '24h' }
      );

      const csrfToken = 'csrf-google-unlink-multi';
      setCsrfToken(csrfToken, multiOAuthUser.id);
      const response = await request(app)
        .delete('/api/auth/google/unlink')
        .set('Authorization', `Bearer ${multiToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      await multiOAuthUser.reload();
      expect(multiOAuthUser.googleId).toBeNull();
      expect(multiOAuthUser.githubId).toBe('99887766'); // GitHub still linked
    });
  });

  describe('User Model OAuth Fields', () => {
    test('should create user with OAuth fields', async () => {
      const githubUser = await User.create({
        username: 'githubuser',
        email: 'github@test.com',
        githubId: '11111111',
        githubAccessToken: 'github-token',
        avatar: 'https://avatars.githubusercontent.com/u/11111111',
        firstNameNative: 'GitHub',
        lastNameNative: 'User',
        role: 'viewer'
      });

      expect(githubUser.githubId).toBe('11111111');
      expect(githubUser.githubAccessToken).toBe('github-token');
      expect(githubUser.avatar).toBe('https://avatars.githubusercontent.com/u/11111111');
      // Password is not set for OAuth-only users
      expect(githubUser.password).toBeFalsy();
    });

    test('should create user with Google OAuth fields', async () => {
      const googleUser = await User.create({
        username: 'googleuser',
        email: 'google@test.com',
        googleId: '22222222',
        googleAccessToken: 'google-token',
        avatar: 'https://lh3.googleusercontent.com/avatar',
        firstNameNative: 'Google',
        lastNameNative: 'User',
        role: 'viewer'
      });

      expect(googleUser.googleId).toBe('22222222');
      expect(googleUser.googleAccessToken).toBe('google-token');
      expect(googleUser.avatar).toBe('https://lh3.googleusercontent.com/avatar');
      expect(googleUser.password).toBeFalsy();
    });

    test('should enforce unique githubId constraint', async () => {
      await User.create({
        username: 'user1',
        email: 'user1@test.com',
        githubId: '99999999',
        role: 'viewer'
      });

      // Try to create another user with same githubId
      await expect(
        User.create({
          username: 'user2',
          email: 'user2@test.com',
          githubId: '99999999',
          role: 'viewer'
        })
      ).rejects.toThrow();
    });

    test('should enforce unique googleId constraint', async () => {
      await User.create({
        username: 'google1',
        email: 'google1@test.com',
        googleId: '88888888',
        role: 'viewer'
      });

      // Try to create another user with same googleId
      await expect(
        User.create({
          username: 'google2',
          email: 'google2@test.com',
          googleId: '88888888',
          role: 'viewer'
        })
      ).rejects.toThrow();
    });
  });
});
