const request = require('supertest');
const { sequelize, User, Location, LocationLink } = require('../src/models');

// Create a test app instance
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, frontendUrl, corsOptions } = require('../src/config/securityHeaders');

const authRoutes = require('../src/routes/authRoutes');
const articleRoutes = require('../src/routes/articleRoutes');
const adminRoutes = require('../src/routes/adminRoutes');

const app = express();
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/articles', articleRoutes);
app.use('/api/admin', adminRoutes);

describe('News Application Integration Tests', () => {
  let adminToken;
  let editorToken;
  let viewerToken;
  let moderatorToken;
  let testArticleId;
  let editorUserId;
  let moderatorUserId;
  let viewerUserId;
  let adminUserId;
  let moderatorLocationId;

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
    await sequelize.sync({ force: true }); // Reset database for tests

    const moderatorLocation = await Location.create({
      name: 'Test Moderator Location',
      type: 'municipality',
      slug: 'test-moderator-location'
    });
    moderatorLocationId = moderatorLocation.id;

    await User.create({
      emailVerified: true,
      username: 'testadmin',
      email: 'admin@test.com',
      password: 'admin123',
      role: 'admin',
      firstNameNative: 'Test',
      lastNameNative: 'Admin'
    });
    const adminUser = await User.findOne({ where: { email: 'admin@test.com' } });
    adminUserId = adminUser?.id;

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'admin@test.com',
        password: 'admin123'
      });

    const adminCookie = loginResponse.headers['set-cookie'].find((cookie) => cookie.startsWith('auth_token='));
    adminToken = adminCookie.split(';')[0].replace('auth_token=', '');
  });

  afterAll(async () => {
    // Close database connection
    await sequelize.close();
  });

  test('should enable schema sync only when explicitly requested outside production', () => {
    // Load startup config before varying the environment so dotenv cannot
    // restore AUTO_SYNC_SCHEMA from a developer's local .env mid-assertion.
    const { shouldSyncSchema } = require('../src/index');
    const originalEnv = process.env.NODE_ENV;
    const originalAutoSync = process.env.AUTO_SYNC_SCHEMA;
    process.env.NODE_ENV = 'test';
    delete process.env.AUTO_SYNC_SCHEMA;
    expect(shouldSyncSchema()).toBe(false);
    process.env.AUTO_SYNC_SCHEMA = 'true';
    expect(shouldSyncSchema()).toBe(true);
    process.env.NODE_ENV = originalEnv;
    if (originalAutoSync === undefined) {
      delete process.env.AUTO_SYNC_SCHEMA;
    } else {
      process.env.AUTO_SYNC_SCHEMA = originalAutoSync;
    }
  });

  test('should disable schema sync in production environments', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const { shouldSyncSchema } = require('../src/index');
    expect(shouldSyncSchema()).toBe(false);
    process.env.NODE_ENV = originalEnv;
  });

  describe('Security Headers Tests', () => {
    test('should include security headers', async () => {
      const response = await request(app)
        .get('/api/articles');

      const cspHeader = response.headers['content-security-policy'];
      expect(cspHeader).toContain("frame-ancestors 'self'");
      expect(cspHeader).toContain(`connect-src 'self' ${frontendUrl}`);
      expect(cspHeader).toContain("img-src 'self' data:");
      expect(cspHeader).toContain("script-src 'self'");
      expect(cspHeader).toContain("style-src 'self'");
      expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
    });
  });

  describe('Authentication Tests', () => {
    test('should register a new user with viewer role', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ age16Confirmed: true, termsVersion: '2027-01',
          username: 'testviewer',
          email: 'viewer@test.com',
          password: 'viewer123',
          firstNameNative: 'Test',
          lastNameNative: 'Viewer'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      const csrfCookie = response.headers['set-cookie'].find((cookie) => cookie.startsWith('csrf_token='));
      expect(csrfCookie).toBeDefined();
      expect(response.body.data.user.role).toBe('viewer');
      viewerUserId = response.body.data.user.id;
      await User.update({ emailVerified: true }, { where: { id: viewerUserId } });
      const viewerCookie = response.headers['set-cookie'].find((cookie) => cookie.startsWith('auth_token='));
      viewerToken = viewerCookie.split(';')[0].replace('auth_token=', '');
    });

    test('should register a new editor user', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ age16Confirmed: true, termsVersion: '2027-01',
          username: 'testeditor',
          email: 'editor@test.com',
          password: 'editor123',
          role: 'editor',
          firstNameNative: 'Test',
          lastNameNative: 'Editor'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('viewer');
      editorUserId = response.body.data.user.id;
      await User.update({ emailVerified: true }, { where: { id: editorUserId } });
    });

    test('admin should update editor role', async () => {
      const csrfToken = 'csrf-admin-role';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/auth/users/${editorUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ role: 'editor' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('editor');
    });

    test('should login as editor with updated role', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'editor@test.com',
          password: 'editor123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('editor');
      const editorCookie = response.headers['set-cookie'].find((cookie) => cookie.startsWith('auth_token='));
      editorToken = editorCookie.split(';')[0].replace('auth_token=', '');
    });

    test('should register a new moderator user', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ age16Confirmed: true, termsVersion: '2027-01',
          username: 'testmoderator',
          email: 'moderator@test.com',
          password: 'moderator123',
          role: 'moderator',
          firstNameNative: 'Test',
          lastNameNative: 'Moderator'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('viewer');
      moderatorUserId = response.body.data.user.id;
      await User.update({ emailVerified: true, homeLocationId: moderatorLocationId }, { where: { id: moderatorUserId } });
    });

    test('admin should update moderator role', async () => {
      await require('../src/models').MunicipalDeclaration.create({
        userId: moderatorUserId, locationId: moderatorLocationId, kind: 'resident', status: 'confirmed', slot: 'current', declaredAt: new Date(),
      });
      const csrfToken = 'csrf-admin-moderator-role';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/auth/users/${moderatorUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ role: 'moderator', locationId: moderatorLocationId });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('moderator');
    });

    test('should prevent removing last admin role', async () => {
      const csrfToken = 'csrf-admin-demote';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/auth/users/${adminUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ role: 'viewer' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should reject invalid role updates', async () => {
      const csrfToken = 'csrf-admin-invalid-role';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/auth/users/${viewerUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ role: 'invalid-role' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid role.');
    });

    test('should return 404 when updating unknown user role', async () => {
      const csrfToken = 'csrf-admin-unknown-role';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/users/99999/role')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ role: 'viewer' });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('User not found.');
    });

    test('should login as moderator with updated role', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'moderator@test.com',
          password: 'moderator123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.role).toBe('moderator');
      const moderatorCookie = response.headers['set-cookie'].find((cookie) => cookie.startsWith('auth_token='));
      moderatorToken = moderatorCookie.split(';')[0].replace('auth_token=', '');
    });

    test('should not register user with duplicate email', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ age16Confirmed: true, termsVersion: '2027-01',
          username: 'duplicate',
          email: 'admin@test.com',
          password: 'password123'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should login with valid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@test.com',
          password: 'admin123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringContaining('auth_token=')]));
    });

    test('should not login with invalid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@test.com',
          password: 'wrongpassword'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('should reject invalid registration data', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ age16Confirmed: true, termsVersion: '2027-01',
          username: 'ab',
          email: 'not-an-email',
          password: '123'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should get user profile with valid token', async () => {
      const response = await request(app)
        .get('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.email).toBe('admin@test.com');
      expect(response.headers['set-cookie']).toEqual(expect.arrayContaining([
        expect.stringContaining('auth_token='),
        expect.stringContaining('csrf_token='),
      ]));
    });

    test('should not get profile without token', async () => {
      const response = await request(app)
        .get('/api/auth/profile');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('should update profile details', async () => {
      const csrfToken = 'csrf-admin-profile';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          username: 'updatedadmin',
          firstNameNative: 'Updated',
          lastNameNative: 'Admin',
          avatar: 'https://example.com/avatar.png',
          avatarColor: '#1d4ed8'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.username).toBe('updatedadmin');
      expect(response.body.data.user.firstNameNative).toBe('Updated');
      expect(response.body.data.user.lastNameNative).toBe('Admin');
      expect(response.body.data.user.avatar).toBe('https://example.com/avatar.png');
      expect(response.body.data.user.avatarColor).toBe('#1d4ed8');
    });

    test('should reject profile updates without CSRF token', async () => {
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          username: 'no-csrf-update'
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid CSRF token.');
    });

    test('should reject invalid profile names', async () => {
      const csrfToken = 'csrf-admin-profile-invalid-names';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          firstNameNative: 'A'.repeat(120),
          lastNameNative: 'B'.repeat(120)
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should reject invalid avatar URL', async () => {
      const csrfToken = 'csrf-admin-avatar';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          avatar: 'not-a-url'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Avatar URL is malformed.');
    });

    test('should reject invalid avatar color format', async () => {
      const csrfToken = 'csrf-admin-color';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          avatarColor: 'blue'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Avatar color must be a valid hex color (#RGB or #RRGGBB).');
    });

    test('should clear avatar fields with null', async () => {
      const csrfToken = 'csrf-admin-clear';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          avatar: null,
          avatarColor: null
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.avatar).toBeNull();
      expect(response.body.data.user.avatarColor).toBeNull();
    });

    test('should update password with current password', async () => {
      const csrfToken = 'csrf-admin-password';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put('/api/auth/password')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          currentPassword: 'admin123',
          newPassword: 'newadmin123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should login with new password', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@test.com',
          password: 'newadmin123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      // Password changes revoke the previous bearer token.
      const cookie = response.headers['set-cookie'].find((value) => value.startsWith('auth_token='));
      adminToken = cookie.split(';')[0].replace('auth_token=', '');
    });

    test('admin should fetch user stats', async () => {
      const response = await request(app)
        .get('/api/auth/users/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.total).toBe(4);
      expect(response.body.data.byRole.admin).toBe(1);
      expect(response.body.data.byRole.editor).toBe(1);
      expect(response.body.data.byRole.moderator).toBe(1);
      expect(response.body.data.byRole.viewer).toBe(1);
    });

    test('admin should fetch users list', async () => {
      const response = await request(app)
        .get('/api/auth/users')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.users.length).toBe(4);
      expect(response.body.data.stats.total).toBe(4);
      const viewerUser = response.body.data.users.find((user) => user.id === viewerUserId);
      expect(viewerUser).toBeDefined();
    });
  });

  describe('Article CRUD Tests', () => {
    test('should create article as authenticated user', async () => {
      const tags = ['feature', 'release'];
      const csrfToken = 'csrf-admin-create-article';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Test Article',
          content: 'This is a test article content that is long enough to pass validation.',
          summary: 'Test summary',
          category: 'Technology',
          status: 'published',
          tags
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.title).toBe('Test Article');
      expect(response.body.data.article.tags).toEqual(tags);
      expect(response.body.data.article.bannerImageUrl).toBe('/images/branding/news default.png');
      testArticleId = response.body.data.article.id;
    });

    test('should reject articles with invalid tags', async () => {
      const csrfToken = 'csrf-admin-invalid-tags';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Invalid Tags Article',
          content: 'This content is long enough to satisfy validation rules.',
          tags: 'not-an-array'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Tags must be an array of strings.');
    });

    test('should not create article without authentication', async () => {
      const response = await request(app)
        .post('/api/articles')
        .send({
          title: 'Unauthorized Article',
          content: 'This should fail'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('should get all published articles (public)', async () => {
      const response = await request(app)
        .get('/api/articles?status=published');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.articles).toBeDefined();
      expect(Array.isArray(response.body.data.articles)).toBe(true);
    });

    test('should require authentication for author filter', async () => {
      const response = await request(app)
        .get(`/api/articles?authorId=${adminUserId}`);

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Authentication required.');
    });

    test('should reject invalid author ID filters', async () => {
      const response = await request(app)
        .get('/api/articles?authorId=not-a-number')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid author ID.');
    });

    test('non-admins can view other users published articles by authorId (for public profile)', async () => {
      const response = await request(app)
        .get(`/api/articles?authorId=${adminUserId}`)
        .set('Authorization', `Bearer ${viewerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      // Only published articles should be visible to a non-admin viewing another user's articles
      const articles = response.body.data.articles;
      expect(Array.isArray(articles)).toBe(true);
      articles.forEach((article) => {
        expect(article.status).toBe('published');
      });
    });

    test('personal draft article should not be visible to admin in general listing', async () => {
      // Create a personal draft article as the viewer user
      const csrfToken = 'csrf-viewer-personal-draft';
      setCsrfToken(csrfToken, viewerUserId);
      const createResp = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'My Private Draft',
          content: 'This is a personal draft article that only the creator should see.',
          status: 'draft',
          type: 'personal'
        });
      expect(createResp.status).toBe(201);
      const personalDraftId = createResp.body.data.article.id;

      // Admin should NOT see this personal draft in the general listing
      const adminListResp = await request(app)
        .get('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminListResp.status).toBe(200);
      const adminArticleIds = adminListResp.body.data.articles.map((a) => a.id);
      expect(adminArticleIds).not.toContain(personalDraftId);

      // The creator (viewer) CAN see it in their own articles
      const viewerListResp = await request(app)
        .get(`/api/articles?authorId=${viewerUserId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(viewerListResp.status).toBe(200);
      const viewerArticleIds = viewerListResp.body.data.articles.map((a) => a.id);
      expect(viewerArticleIds).toContain(personalDraftId);

      // Admin accessing the article directly should also be denied
      const adminGetResp = await request(app)
        .get(`/api/articles/${personalDraftId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminGetResp.status).toBe(403);

      // Clean up
      const csrfTokenDelete = 'csrf-viewer-personal-draft-delete';
      setCsrfToken(csrfTokenDelete, viewerUserId);
      await request(app)
        .delete(`/api/articles/${personalDraftId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfTokenDelete));
    });

    test('personal published article should be visible via authorId filter by non-owner', async () => {
      // testArticleId is the admin's published personal article (type defaults to 'personal')
      const response = await request(app)
        .get(`/api/articles?authorId=${adminUserId}&status=published`)
        .set('Authorization', `Bearer ${viewerToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const articleIds = response.body.data.articles.map((a) => a.id);
      expect(articleIds).toContain(testArticleId);
    });

    test('should get single article by ID', async () => {
      const response = await request(app)
        .get(`/api/articles/${testArticleId}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.id).toBe(testArticleId);
    });

    test('should update article as author', async () => {
      const csrfToken = 'csrf-admin-update-article';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/articles/${testArticleId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Updated Test Article',
          tags: ['updated', 'news'],
          bannerImageUrl: 'https://example.com/banner.png'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.title).toBe('Updated Test Article');
      expect(response.body.data.article.tags).toEqual(['updated', 'news']);
      expect(response.body.data.article.bannerImageUrl).toBe('https://example.com/banner.png');
    });

    test('should reject invalid article status update', async () => {
      const csrfToken = 'csrf-admin-update-invalid-status';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/articles/${testArticleId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          status: 'invalid-status'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should update article as editor (different user)', async () => {
      const csrfToken = 'csrf-editor-update-article';
      setCsrfToken(csrfToken, editorUserId);
      const response = await request(app)
        .put(`/api/articles/${testArticleId}`)
        .set('Authorization', `Bearer ${editorToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Editor Updated Article'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should not delete article as viewer', async () => {
      const csrfToken = 'csrf-viewer-delete';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .delete(`/api/articles/${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should delete article as admin', async () => {
      const csrfToken = 'csrf-admin-delete';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .delete(`/api/articles/${testArticleId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should return 404 for non-existent article', async () => {
      const response = await request(app)
        .get('/api/articles/99999');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should create a video article with type=video', async () => {
      const csrfToken = 'csrf-admin-create-video';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Test YouTube Video',
          content: '',
          summary: 'Rick Astley',
          type: 'video',
          status: 'published',
          category: 'Entertainment',
          sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          sourceProvider: 'youtube',
          embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
          sourceMeta: {
            title: 'Rick Astley – Never Gonna Give You Up',
            authorName: 'Rick Astley',
            thumbnailUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'
          }
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.type).toBe('video');
      expect(response.body.data.article.sourceProvider).toBe('youtube');
      expect(response.body.data.article.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
    });

    test('publishes a TikTok without an author, cover or description using non-null content', async () => {
      const csrfToken = 'csrf-admin-create-tiktok';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'protothema.gr on TikTok', content: '', summary: '',
          type: 'video', status: 'published',
          sourceUrl: 'https://www.tiktok.com/@protothema.gr/video/7704638628303097121?_r=1&_t=ZN-9COPFaNZalC',
          sourceProvider: 'tiktok',
          embedUrl: 'https://www.tiktok.com/embed/v2/7704638628303097121',
          sourceMeta: { videoKind: 'news', title: 'protothema.gr on TikTok', authorName: null, thumbnailUrl: null },
        });

      expect(response.status).toBe(201);
      expect(response.body.data.article).toMatchObject({ content: '', sourceProvider: 'tiktok', status: 'published' });
    });

    test('should list video articles via type filter', async () => {
      const response = await request(app)
        .get('/api/articles?type=video&status=published');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.articles.length).toBeGreaterThan(0);
      expect(response.body.data.articles.every((a) => a.type === 'video')).toBe(true);
    });
  });

  describe('Role-Based Access Control Tests', () => {
    let viewerArticleId;

    test('viewer should be able to create their own article', async () => {
      const csrfToken = 'csrf-viewer-create';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Viewer Article',
          content: 'This is an article created by a viewer user.',
          status: 'draft'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      viewerArticleId = response.body.data.article.id;
    });

    test('viewer should be able to update their own article', async () => {
      const csrfToken = 'csrf-viewer-update';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .put(`/api/articles/${viewerArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Updated Viewer Article'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('editor should be able to update any article', async () => {
      const csrfToken = 'csrf-editor-update';
      setCsrfToken(csrfToken, editorUserId);
      const response = await request(app)
        .put(`/api/articles/${viewerArticleId}`)
        .set('Authorization', `Bearer ${editorToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Editor Modified Viewer Article'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('viewer should be able to delete their own article', async () => {
      const csrfToken = 'csrf-viewer-delete-own';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .delete(`/api/articles/${viewerArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });
  });

  describe('Moderator Article Permissions Tests', () => {
    let inScopeArticleId;
    let outOfScopeArticleId;
    let childLocationId;
    let otherLocationId;

    beforeAll(async () => {
      // Create a child location under moderatorLocationId
      const childLocation = await Location.create({
        name: 'Child Location',
        type: 'municipality',
        slug: 'child-location',
        parent_id: moderatorLocationId
      });
      childLocationId = childLocation.id;

      // Create an unrelated location outside moderator scope
      const otherLocation = await Location.create({
        name: 'Other Location',
        type: 'municipality',
        slug: 'other-location'
      });
      otherLocationId = otherLocation.id;
    });

    test('admin creates article linked to moderator home location (in scope)', async () => {
      const csrfToken = 'csrf-admin-create-inscope';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'In-Scope Article',
          content: 'This article is linked to the moderator home location.',
          status: 'draft'
        });

      expect(response.status).toBe(201);
      inScopeArticleId = response.body.data.article.id;

      // Link the article to the moderator's home location
      await LocationLink.create({
        location_id: moderatorLocationId,
        entity_type: 'article',
        entity_id: inScopeArticleId
      });
    });

    test('admin creates article linked only to out-of-scope location', async () => {
      const csrfToken = 'csrf-admin-create-outofscope';
      setCsrfToken(csrfToken, adminUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Out-of-Scope Article',
          content: 'This article is linked to an unrelated location.',
          status: 'draft'
        });

      expect(response.status).toBe(201);
      outOfScopeArticleId = response.body.data.article.id;

      // Link the article to an unrelated location
      await LocationLink.create({
        location_id: otherLocationId,
        entity_type: 'article',
        entity_id: outOfScopeArticleId
      });
    });

    test('moderator can update article linked to their home location', async () => {
      const csrfToken = 'csrf-moderator-update-inscope';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .put(`/api/articles/${inScopeArticleId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ title: 'Moderator Updated In-Scope Article' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('moderator cannot update article linked only to out-of-scope location', async () => {
      const csrfToken = 'csrf-moderator-update-outofscope';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .put(`/api/articles/${outOfScopeArticleId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({ title: 'Should Not Update' });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('moderator can update article linked to a descendant location', async () => {
      // Create an article linked to the child location (descendant of moderator scope)
      const csrfToken = 'csrf-admin-create-child';
      setCsrfToken(csrfToken, adminUserId);
      const createResp = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Child Location Article',
          content: 'This article is linked to a descendant location.',
          status: 'draft'
        });

      expect(createResp.status).toBe(201);
      const childArticleId = createResp.body.data.article.id;

      await LocationLink.create({
        location_id: childLocationId,
        entity_type: 'article',
        entity_id: childArticleId
      });

      const csrfToken2 = 'csrf-moderator-update-child';
      setCsrfToken(csrfToken2, moderatorUserId);
      const response = await request(app)
        .put(`/api/articles/${childArticleId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken2))
        .send({ title: 'Moderator Updated Child Article' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // Clean up
      await request(app)
        .delete(`/api/articles/${childArticleId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaderFor('csrf-admin-delete-child'));
    });

    test('moderator can delete article linked to their home location', async () => {
      const csrfToken = 'csrf-moderator-delete-inscope';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .delete(`/api/articles/${inScopeArticleId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('moderator cannot delete article linked only to out-of-scope location', async () => {
      const csrfToken = 'csrf-moderator-delete-outofscope';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .delete(`/api/articles/${outOfScopeArticleId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Admin Health Checks', () => {
    test('admin should fetch health status', async () => {
      const response = await request(app)
        .get('/api/admin/health')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('healthy');
      expect(response.body.checks).toBeDefined();
    });

    test('should require authentication for health status', async () => {
      const response = await request(app)
        .get('/api/admin/health');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('viewer should not access health status', async () => {
      const response = await request(app)
        .get('/api/admin/health')
        .set('Authorization', `Bearer ${viewerToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('News Workflow Tests', () => {
    let newsArticleId;

    test('should create article with news type', async () => {
      const csrfToken = 'csrf-viewer-news';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Breaking News Article',
          content: 'This is a news article that needs moderation approval.',
          summary: 'Breaking news summary',
          category: 'News',
          status: 'draft',
          type: 'news'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.type).toBe('news');
      expect(response.body.data.article.newsApprovedAt).toBeNull();
      newsArticleId = response.body.data.article.id;
    });

    test('should not approve news without moderator/admin role', async () => {
      const csrfToken = 'csrf-viewer-approve';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .post(`/api/articles/${newsArticleId}/approve-news`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('moderator should approve news successfully', async () => {
      const csrfToken = 'csrf-moderator-approve';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .post(`/api/articles/${newsArticleId}/approve-news`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken));

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.newsApprovedAt).toBeTruthy();
      expect(response.body.data.article.status).toBe('published');
    });

    test('should return only approved news items', async () => {
      const csrfToken = 'csrf-viewer-news-unapproved';
      setCsrfToken(csrfToken, viewerUserId);
      const createResponse = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Unapproved Published News',
          content: 'This news item should not appear in public listings.',
          summary: 'Unapproved news summary',
          status: 'published',
          type: 'news'
      });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.data.article.status).toBe('draft');
      const unapprovedNewsId = createResponse.body.data.article.id;

      const response = await request(app)
        .get('/api/articles?type=news');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const newsArticles = response.body.data.articles || [];
      const newsIds = newsArticles.map(article => article.id);
      expect(newsIds).toContain(newsArticleId);
      expect(newsIds).not.toContain(unapprovedNewsId);
      expect(newsArticles.every(article => article.newsApprovedAt)).toBe(true);

      const directResponse = await request(app)
        .get(`/api/articles/${unapprovedNewsId}`);
      expect(directResponse.status).toBe(403);
    });

    test('should support homepage latest approved news query params', async () => {
      const csrfToken = 'csrf-viewer-second-news';
      setCsrfToken(csrfToken, viewerUserId);
      const createSecondNewsResponse = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Second Approved News',
          content: 'This is another news item that will be approved later.',
          summary: 'Second approved news summary',
          status: 'draft',
          type: 'news'
        });

      const secondNewsId = createSecondNewsResponse.body.data.article.id;

      const csrfTokenApprove = 'csrf-moderator-second-approve';
      setCsrfToken(csrfTokenApprove, moderatorUserId);
      await request(app)
        .post(`/api/articles/${secondNewsId}/approve-news`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfTokenApprove));

      const response = await request(app)
        .get('/api/articles?status=published&isNews=true&newsApproved=true&orderBy=newsApprovedAt&order=desc&limit=2');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const newsArticles = response.body.data.articles || [];
      expect(newsArticles.length).toBeGreaterThan(0);
      expect(newsArticles[0].id).toBe(secondNewsId);
      expect(newsArticles.every(article => article.newsApprovedAt)).toBe(true);
    });

    test('should not approve already approved news', async () => {
      const csrfToken = 'csrf-moderator-approve-repeat';
      setCsrfToken(csrfToken, moderatorUserId);
      const response = await request(app)
        .post(`/api/articles/${newsArticleId}/approve-news`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfToken));

      // Should still succeed but article is already approved
      expect(response.status).toBe(200);
    });

    test('should not approve article not flagged as news', async () => {
      // Create a regular article
      const csrfToken = 'csrf-viewer-regular';
      setCsrfToken(csrfToken, viewerUserId);
      const createResponse = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Regular Article',
          content: 'This is not a news article.',
          status: 'draft',
          type: 'personal'
        });

      const regularArticleId = createResponse.body.data.article.id;

      const csrfTokenApprove = 'csrf-moderator-regular-approve';
      setCsrfToken(csrfTokenApprove, moderatorUserId);
      const response = await request(app)
        .post(`/api/articles/${regularArticleId}/approve-news`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaderFor(csrfTokenApprove));

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not flagged as news');
    });

    test('should update article and maintain news type', async () => {
      const csrfToken = 'csrf-viewer-update-news';
      setCsrfToken(csrfToken, viewerUserId);
      const response = await request(app)
        .put(`/api/articles/${newsArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'Updated Breaking News Article'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.type).toBe('news');
    });

    test('should allow author to change article from news to personal', async () => {
      // Create a news article
      const csrfToken = 'csrf-viewer-unflag';
      setCsrfToken(csrfToken, viewerUserId);
      const createResponse = await request(app)
        .post('/api/articles')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfToken))
        .send({
          title: 'News to Unflag',
          content: 'This will be unflagged as news.',
          type: 'news'
        });

      const articleId = createResponse.body.data.article.id;

      // Unflag as news
      const csrfTokenUpdate = 'csrf-viewer-unflag-update';
      setCsrfToken(csrfTokenUpdate, viewerUserId);
      const response = await request(app)
        .put(`/api/articles/${articleId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaderFor(csrfTokenUpdate))
        .send({
          type: 'personal'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.article.type).toBe('personal');
      expect(response.body.data.article.newsApprovedAt).toBeNull();
    });
  });
});
