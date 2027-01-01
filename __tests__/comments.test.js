const request = require('supertest');
const { sequelize, User, Article, Poll, Comment, Location, CivicQuestion, Notification } = require('../src/models');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../src/config/securityHeaders');

const authRoutes = require('../src/routes/authRoutes');
const articleRoutes = require('../src/routes/articleRoutes');
const pollRoutes = require('../src/routes/pollRoutes');
const followRoutes = require('../src/routes/followRoutes');
const commentRoutes = require('../src/routes/commentRoutes');

const app = express();
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/articles', articleRoutes);
app.use('/api/polls', pollRoutes);
app.use('/api/users', followRoutes);
app.use('/api/comments', commentRoutes);

describe('Comment System Tests', () => {
  let adminToken, adminUserId;
  let authorToken, authorUserId;
  let viewerToken, viewerUserId;
  let moderatorToken, moderatorUserId;
  let testArticleId;
  let testPollId;
  let testCivicQuestionId;
  let locationId;

  const csrfToken = 'test-csrf-token-comments';

  const csrfHeaders = (userId) => {
    const { storeCsrfToken } = require('../src/utils/csrf');
    storeCsrfToken(csrfToken, userId);
    return {
      Cookie: [`csrf_token=${csrfToken}`],
      'x-csrf-token': csrfToken
    };
  };

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    // Create a location for the poll
    const loc = await Location.create({
      name: 'Comment Test City',
      type: 'city',
      slug: 'comment-test-city',
      latitude: 0,
      longitude: 0
    });
    locationId = loc.id;

    // Register users
    const registerAndLogin = async (username, role) => {
      await request(app).post('/api/auth/register').send({ age16Confirmed: true, termsVersion: '2027-01',
        username,
        email: `${username}@test.com`,
        password: 'Test1234!'
      });
      const user = await User.findOne({ where: { username } });
      await user.update({ emailVerified: true });
      await user.update({ role });
      const loginRes = await request(app).post('/api/auth/login').send({
        email: `${username}@test.com`,
        password: 'Test1234!'
      });
      const authCookie = loginRes.headers['set-cookie'].find(c => c.startsWith('auth_token='));
      const token = authCookie.split(';')[0].replace('auth_token=', '');
      return { token, id: user.id };
    };

    ({ token: adminToken, id: adminUserId } = await registerAndLogin('cmt_admin', 'admin'));
    ({ token: authorToken, id: authorUserId } = await registerAndLogin('cmt_author', 'editor'));
    ({ token: viewerToken, id: viewerUserId } = await registerAndLogin('cmt_viewer', 'viewer'));
    ({ token: moderatorToken, id: moderatorUserId } = await registerAndLogin('cmt_moderator', 'moderator'));

    // Create a test article
    const articleRes = await request(app)
      .post('/api/articles')
      .set('Authorization', `Bearer ${authorToken}`)
      .set(csrfHeaders(authorUserId))
      .send({ title: 'Comment Test Article', content: 'Article content for comment testing.', status: 'published' });
    testArticleId = articleRes.body.data?.article?.id;

    // Create a test poll
    const pollRes = await request(app)
      .post('/api/polls')
      .set('Authorization', `Bearer ${authorToken}`)
      .set(csrfHeaders(authorUserId))
      .send({
        title: 'Comment Test Poll',
        type: 'simple',
        locationId,
        options: [{ text: 'Option A' }, { text: 'Option B' }]
      });
    testPollId = pollRes.body.data?.id || pollRes.body.id;

    // Create a test civic question directly via model
    const cq = await CivicQuestion.create({
      title: 'Comment Test Civic Question',
      sourceType: 'other',
      creatorId: authorUserId,
      commentsEnabled: true,
      commentsLocked: false,
    });
    testCivicQuestionId = cq.id;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── GET /api/comments ────────────────────────────────────────────────────

  describe('GET /api/comments', () => {
    it('should allow unauthenticated access (comments are publicly readable)', async () => {
      const res = await request(app).get(`/api/comments?entityType=article&entityId=${testArticleId}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return 400 when entityType is missing', async () => {
      const res = await request(app)
        .get(`/api/comments?entityId=${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for invalid entityType', async () => {
      const res = await request(app)
        .get(`/api/comments?entityType=bogus&entityId=${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for non-numeric entityId', async () => {
      const res = await request(app)
        .get('/api/comments?entityType=article&entityId=abc')
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(400);
    });

    it('should return empty comment list for a new article', async () => {
      const res = await request(app)
        .get(`/api/comments?entityType=article&entityId=${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.comments).toEqual([]);
    });

    it('should return 200 for civic_question entityType', async () => {
      const res = await request(app)
        .get(`/api/comments?entityType=civic_question&entityId=${testCivicQuestionId}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.comments)).toBe(true);
    });

    it('should return 200 for location entityType', async () => {
      const res = await request(app)
        .get(`/api/comments?entityType=location&entityId=${locationId}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.comments)).toBe(true);
    });
  });

  // ─── POST /api/comments ───────────────────────────────────────────────────

  describe('POST /api/comments', () => {
    it('should require authentication', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set(csrfHeaders(0))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Hello' });
      expect(res.status).toBe(401);
    });

    it('should reject empty body', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: '   ' });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject body over 10000 chars', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'x'.repeat(10001) });
      expect(res.status).toBe(400);
    });

    it('should reject invalid entityType', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'invalid', entityId: testArticleId, body: 'Hello' });
      expect(res.status).toBe(400);
    });

    it('should return 404 when entity does not exist', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: 99999, body: 'Hello' });
      expect(res.status).toBe(404);
    });

    it('should successfully create a top-level comment on an article', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'First comment!' });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.comment).toMatchObject({
        entityType: 'article',
        entityId: testArticleId,
        body: 'First comment!',
        status: 'visible',
        parentId: null
      });
      expect(res.body.data.comment.author).toMatchObject({ id: viewerUserId });
    });

    it('should successfully create a reply (parentId)', async () => {
      // First create a parent
      const parentRes = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Parent comment' });
      const parentId = parentRes.body.data.comment.id;

      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, parentId, body: 'Reply comment' });
      expect(res.status).toBe(201);
      expect(res.body.data.comment.parentId).toBe(parentId);
    });

    it('should reject parentId that belongs to a different entity', async () => {
      // Create a comment on the poll
      const pollCmt = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'poll', entityId: testPollId, body: 'Poll comment' });
      const pollCommentId = pollCmt.body.data.comment.id;

      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, parentId: pollCommentId, body: 'Cross-entity reply' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/different entity/i);
    });

    it('should return 404 for non-existent parentId', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, parentId: 99999, body: 'Reply' });
      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/parent comment not found/i);
    });

    it('should create a comment on a poll', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'poll', entityId: testPollId, body: 'Poll comment!' });
      expect(res.status).toBe(201);
      expect(res.body.data.comment.entityType).toBe('poll');
    });

    it('should create a comment on a user_profile', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'user_profile', entityId: authorUserId, body: 'Nice profile!' });
      expect(res.status).toBe(201);
      expect(res.body.data.comment.entityType).toBe('user_profile');
    });

    it('should create a comment on a civic_question', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'civic_question', entityId: testCivicQuestionId, body: 'Civic comment!' });
      expect(res.status).toBe(201);
      expect(res.body.data.comment.entityType).toBe('civic_question');
    });

    it('should create a comment on a location wall', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'location', entityId: locationId, body: 'Local wall post!' });
      expect(res.status).toBe(201);
      expect(res.body.data.comment.entityType).toBe('location');
    });

    it('should return 404 when location entity does not exist', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'location', entityId: 99999, body: 'Missing location' });
      expect(res.status).toBe(404);
    });

    it('should return 404 when civic_question entity does not exist', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'civic_question', entityId: 99999, body: 'Missing CQ' });
      expect(res.status).toBe(404);
    });

    it('should block POST when civic_question commentsEnabled=false', async () => {
      await CivicQuestion.update({ commentsEnabled: false }, { where: { id: testCivicQuestionId } });
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'civic_question', entityId: testCivicQuestionId, body: 'Should be blocked' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/disabled/i);
      // Restore
      await CivicQuestion.update({ commentsEnabled: true }, { where: { id: testCivicQuestionId } });
    });

    it('should block POST when civic_question commentsLocked=true', async () => {
      await CivicQuestion.update({ commentsLocked: true }, { where: { id: testCivicQuestionId } });
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'civic_question', entityId: testCivicQuestionId, body: 'Should be locked' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/locked/i);
      // Restore
      await CivicQuestion.update({ commentsLocked: false }, { where: { id: testCivicQuestionId } });
    });
  });

  // ─── GET comments after creation ─────────────────────────────────────────

  describe('GET /api/comments after creation', () => {
    it('should return created comments with author info', async () => {
      const res = await request(app)
        .get(`/api/comments?entityType=article&entityId=${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.comments.length).toBeGreaterThan(0);
      const comment = res.body.data.comments[0];
      expect(comment).toHaveProperty('author');
      expect(comment.author).toHaveProperty('username');
    });
  });

  // ─── PATCH /:id/hide ──────────────────────────────────────────────────────

  describe('PATCH /api/comments/:id/hide', () => {
    let targetCommentId;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'To be hidden' });
      targetCommentId = res.body.data.comment.id;
    });

    it('should deny hide to non-moderator non-owner', async () => {
      // viewerToken is not the article author or admin/moderator
      // But viewerToken IS the comment author, not the entity owner
      const otherUserRes = await request(app).post('/api/auth/register').send({ age16Confirmed: true, termsVersion: '2027-01',
        username: 'hide_test_user',
        email: 'hide_test@test.com',
        password: 'Test1234!'
      });
      const otherLoginRes = await request(app).post('/api/auth/login').send({
        email: 'hide_test@test.com',
        password: 'Test1234!'
      });
      const otherAuthCookie = otherLoginRes.headers['set-cookie'].find(c => c.startsWith('auth_token='));
      const otherToken = otherAuthCookie.split(';')[0].replace('auth_token=', '');
      const otherUser = await User.findOne({ where: { username: 'hide_test_user' } });
      await otherUser.update({ emailVerified: true });

      const res = await request(app)
        .patch(`/api/comments/${targetCommentId}/hide`)
        .set('Authorization', `Bearer ${otherToken}`)
        .set(csrfHeaders(otherUser.id));
      expect(res.status).toBe(403);
    });

    it('should allow admin to hide a comment', async () => {
      const res = await request(app)
        .patch(`/api/comments/${targetCommentId}/hide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/hidden/i);
    });

    it('should allow moderator to hide a comment', async () => {
      const newCmt = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Moderator will hide this' });
      const cmtId = newCmt.body.data.comment.id;

      const res = await request(app)
        .patch(`/api/comments/${cmtId}/hide`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeaders(moderatorUserId));
      expect(res.status).toBe(200);
    });

    it('should return 404 for non-existent comment', async () => {
      const res = await request(app)
        .patch('/api/comments/99999/hide')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(404);
    });

    it('should return 404 when trying to hide a non-existent (deleted) comment', async () => {
      // Hard-delete the comment first via the API
      await request(app)
        .delete(`/api/comments/${targetCommentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));

      const res = await request(app)
        .patch(`/api/comments/${targetCommentId}/hide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(404);
    });
  });

  // ─── PATCH /:id/unhide ────────────────────────────────────────────────────

  describe('PATCH /api/comments/:id/unhide', () => {
    let hiddenCommentId;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'To be unhidden' });
      hiddenCommentId = res.body.data.comment.id;
      // Hide it
      await Comment.findByPk(hiddenCommentId).then(c => c.update({ status: 'hidden' }));
    });

    it('should allow admin to unhide a comment', async () => {
      const res = await request(app)
        .patch(`/api/comments/${hiddenCommentId}/unhide`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/unhidden/i);
    });

    it('should return 404 for non-existent comment', async () => {
      const res = await request(app)
        .patch('/api/comments/99999/unhide')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(404);
    });
  });

  // ─── DELETE /api/comments/:id ─────────────────────────────────────────────

  describe('DELETE /api/comments/:id', () => {
    let commentToDelete;
    let otherUserCommentId;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'To be deleted by author' });
      commentToDelete = res.body.data.comment.id;

      const res2 = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${authorToken}`)
        .set(csrfHeaders(authorUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Author comment' });
      otherUserCommentId = res2.body.data.comment.id;
    });

    it('should allow the author to delete their own comment', async () => {
      const res = await request(app)
        .delete(`/api/comments/${commentToDelete}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/deleted/i);
    });

    it('should hard-delete (comment is permanently removed from DB)', async () => {
      const deleted = await Comment.findByPk(commentToDelete);
      expect(deleted).toBeNull();
    });

    it('should deny delete to non-author non-privileged user', async () => {
      // Register a fresh viewer
      await request(app).post('/api/auth/register').send({ age16Confirmed: true, termsVersion: '2027-01',
        username: 'del_deny_user',
        email: 'del_deny@test.com',
        password: 'Test1234!'
      });
      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'del_deny@test.com',
        password: 'Test1234!'
      });
      const denyAuthCookie = loginRes.headers['set-cookie'].find(c => c.startsWith('auth_token='));
      const denyToken = denyAuthCookie.split(';')[0].replace('auth_token=', '');
      const denyUser = await User.findOne({ where: { username: 'del_deny_user' } });
      await denyUser.update({ emailVerified: true });

      const res = await request(app)
        .delete(`/api/comments/${otherUserCommentId}`)
        .set('Authorization', `Bearer ${denyToken}`)
        .set(csrfHeaders(denyUser.id));
      expect(res.status).toBe(403);
    });

    it('should allow admin to delete any comment', async () => {
      const res = await request(app)
        .delete(`/api/comments/${otherUserCommentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(200);
    });

    it('should return 404 when trying to delete an already deleted comment', async () => {
      const res = await request(app)
        .delete(`/api/comments/${commentToDelete}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it('should return 404 for non-existent comment', async () => {
      const res = await request(app)
        .delete('/api/comments/99999')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId));
      expect(res.status).toBe(404);
    });
  });

  // ─── Deleted comment is absent from GET ──────────────────────────────────

  describe('Deleted comment is absent from GET', () => {
    it('should not return a deleted comment in GET results', async () => {
      const createRes = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Will be deleted' });
      const cmtId = createRes.body.data.comment.id;

      await request(app)
        .delete(`/api/comments/${cmtId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId));

      const getRes = await request(app)
        .get(`/api/comments?entityType=article&entityId=${testArticleId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      const found = getRes.body.data.comments.find(c => c.id === cmtId);
      expect(found).toBeUndefined();
    });
  });

  describe('Thread visibility and navigation', () => {
    it('applies article visibility to reading and posting comments', async () => {
      const article = await Article.create({ title: 'Unpublished article', authorId: authorUserId });
      const thread = { entityType: 'article', entityId: article.id };
      await Comment.create({ ...thread, authorId: authorUserId, body: 'Draft discussion' });

      const hidden = await request(app).get('/api/comments').query(thread);
      expect(hidden.status).toBe(404);
      const denied = await request(app).post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`).set(csrfHeaders(viewerUserId))
        .send({ ...thread, body: 'Cannot access this draft' });
      expect(denied.status).toBe(404);

      const allowed = await request(app).get('/api/comments').query(thread).set('Authorization', `Bearer ${authorToken}`);
      expect(allowed.status).toBe(200);
      expect(allowed.body.data.comments[0].body).toBe('Draft discussion');
      expect(allowed.headers['cache-control']).toContain('no-store');
    });

    it('limits restricted poll comments to eligible viewers', async () => {
      const poll = await Poll.findByPk(testPollId);
      const previousVisibility = poll.visibility;
      const thread = { entityType: 'poll', entityId: poll.id };
      try {
        await poll.update({ visibility: 'private' });
        expect((await request(app).get('/api/comments').query(thread)).status).toBe(404);
        const signedIn = await request(app).get('/api/comments').query(thread).set('Authorization', `Bearer ${viewerToken}`);
        expect(signedIn.status).toBe(200);

        await poll.update({ visibility: 'locals_only' });
        const nonlocal = await request(app).get('/api/comments').query(thread).set('Authorization', `Bearer ${viewerToken}`);
        expect(nonlocal.status).toBe(404);
        const denied = await request(app).post('/api/comments')
          .set('Authorization', `Bearer ${viewerToken}`).set(csrfHeaders(viewerUserId))
          .send({ ...thread, body: 'Not a local member' });
        expect(denied.status).toBe(404);
      } finally {
        await poll.update({ visibility: previousVisibility });
      }
    });

    it('respects hidden profiles and sign-in-only civic questions', async () => {
      const profile = await User.findByPk(authorUserId);
      const question = await CivicQuestion.findByPk(testCivicQuestionId);
      const previousProfileVisibility = profile.profileVisibility;
      const previousQuestionVisibility = question.visibility;
      const profileThread = { entityType: 'user_profile', entityId: profile.id };
      const questionThread = { entityType: 'civic_question', entityId: question.id };
      try {
        await profile.update({ profileVisibility: 'hidden' });
        const hidden = await request(app).get('/api/comments').query(profileThread)
          .set('Authorization', `Bearer ${viewerToken}`);
        expect(hidden.status).toBe(404);
        const denied = await request(app).post('/api/comments')
          .set('Authorization', `Bearer ${viewerToken}`).set(csrfHeaders(viewerUserId))
          .send({ ...profileThread, body: 'Cannot access this profile' });
        expect(denied.status).toBe(404);
        const ownProfile = await request(app).get('/api/comments').query(profileThread)
          .set('Authorization', `Bearer ${authorToken}`);
        expect(ownProfile.status).toBe(200);

        await question.update({ visibility: 'private' });
        expect((await request(app).get('/api/comments').query(questionThread)).status).toBe(404);
        const signedIn = await request(app).get('/api/comments').query(questionThread)
          .set('Authorization', `Bearer ${viewerToken}`);
        expect(signedIn.status).toBe(200);
      } finally {
        await profile.update({ profileVisibility: previousProfileVisibility });
        await question.update({ visibility: previousQuestionVisibility });
      }
    });

    it('paginates top-level comments and includes the branch of an older linked reply', async () => {
      const article = await Article.create({ title: 'Paginated discussion', status: 'published', authorId: authorUserId });
      const thread = { entityType: 'article', entityId: article.id };
      const values = { ...thread, authorId: viewerUserId, body: 'Discussion' };
      const oldest = await Comment.create(values);
      const reply = await Comment.create({ ...values, parentId: oldest.id });
      await Comment.bulkCreate(Array.from({ length: 20 }, () => values));

      const first = await request(app).get('/api/comments').query(thread);
      expect(first.status).toBe(200);
      expect(first.body.data.comments).toHaveLength(20);
      expect(first.body.data.totalCount).toBe(22);
      expect(first.body.data.comments.some(comment => comment.id === oldest.id)).toBe(false);
      const { nextCursor } = first.body.data;
      expect(nextCursor).toBeGreaterThan(oldest.id);

      const linked = await request(app).get('/api/comments').query({ ...thread, targetId: reply.id });
      expect(linked.body.data.nextCursor).toBe(nextCursor);
      expect(linked.body.data.comments).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: oldest.id, parentId: null }),
        expect.objectContaining({ id: reply.id, parentId: oldest.id }),
      ]));

      const next = await request(app).get('/api/comments').query({ ...thread, before: nextCursor });
      expect(next.body.data.comments.map(comment => comment.id)).toEqual([oldest.id, reply.id]);
      expect(next.body.data.nextCursor).toBeNull();
    });
  });

  it('clears deleted parent content while preserving replies and their links', async () => {
    const article = await Article.create({ title: 'Delete a thread parent', status: 'published', authorId: authorUserId });
    const thread = { entityType: 'article', entityId: article.id };
    const parent = await Comment.create({ ...thread, authorId: viewerUserId, body: 'Removed content' });
    const reply = await Comment.create({ ...thread, authorId: authorUserId, parentId: parent.id, body: 'Keep this reply' });

    const removed = await request(app).delete(`/api/comments/${parent.id}`)
      .set('Authorization', `Bearer ${viewerToken}`).set(csrfHeaders(viewerUserId));
    expect(removed.status).toBe(200);
    expect(removed.body.data.comment).toMatchObject({ id: parent.id, status: 'deleted', body: null });
    expect(removed.body.data.comment).not.toHaveProperty('authorId');
    expect((await parent.reload()).body).toBe('');

    const read = await request(app).get('/api/comments').query({ ...thread, targetId: reply.id });
    expect(read.body.data.totalCount).toBe(1);
    expect(read.body.data.comments).toEqual([
      removed.body.data.comment,
      expect.objectContaining({ id: reply.id, parentId: parent.id, body: 'Keep this reply' }),
    ]);

    const restore = await request(app).patch(`/api/comments/${parent.id}/unhide`)
      .set('Authorization', `Bearer ${adminToken}`).set(csrfHeaders(adminUserId));
    expect(restore.status).toBe(404);
    const newReply = await request(app).post('/api/comments')
      .set('Authorization', `Bearer ${authorToken}`).set(csrfHeaders(authorUserId))
      .send({ ...thread, parentId: parent.id, body: 'Reply to removed comment' });
    expect(newReply.status).toBe(404);
  });

  it('notifies the parent comment author once when they also own the article', async () => {
    const article = await Article.create({ title: 'Reply notification', status: 'published', authorId: authorUserId });
    const thread = { entityType: 'article', entityId: article.id };
    const parent = await Comment.create({ ...thread, authorId: authorUserId, body: 'Article owner comment' });
    const posted = await request(app).post('/api/comments')
      .set('Authorization', `Bearer ${viewerToken}`).set(csrfHeaders(viewerUserId))
      .send({ ...thread, parentId: parent.id, body: 'New reply' });
    expect(posted.status).toBe(201);
    const id = posted.body.data.comment.id;
    const where = { entityType: 'comment', entityId: id };
    let notifications = [];
    for (let attempt = 0; attempt < 50 && !notifications.length; attempt++) {
      notifications = await Notification.findAll({ where, raw: true });
      if (!notifications.length) await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(notifications).toEqual([
      expect.objectContaining({
        userId: authorUserId,
        actorId: viewerUserId,
        title: 'Νέα απάντηση στο σχόλιό σου',
        actionUrl: `/articles/${article.id}#comment-${id}`,
      }),
    ]);
  });

  // ─── PATCH /api/articles/:id/comment-settings ─────────────────────────────

  describe('PATCH /api/articles/:id/comment-settings', () => {
    it('should allow article author to update comment settings', async () => {
      const res = await request(app)
        .patch(`/api/articles/${testArticleId}/comment-settings`)
        .set('Authorization', `Bearer ${authorToken}`)
        .set(csrfHeaders(authorUserId))
        .send({ commentsEnabled: false, commentsLocked: true });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.commentsEnabled).toBe(false);
      expect(res.body.data.commentsLocked).toBe(true);
    });

    it('should block comments when commentsEnabled=false', async () => {
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Should be blocked' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/disabled/i);
    });

    it('should block comments when commentsLocked=true', async () => {
      // Re-enable but keep locked
      await request(app)
        .patch(`/api/articles/${testArticleId}/comment-settings`)
        .set('Authorization', `Bearer ${authorToken}`)
        .set(csrfHeaders(authorUserId))
        .send({ commentsEnabled: true, commentsLocked: true });

      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, body: 'Should be locked' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/locked/i);
    });

    it('should deny settings update to non-author non-privileged user', async () => {
      const res = await request(app)
        .patch(`/api/articles/${testArticleId}/comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ commentsEnabled: true });
      expect(res.status).toBe(403);
    });

    it('should allow admin to update comment settings', async () => {
      const res = await request(app)
        .patch(`/api/articles/${testArticleId}/comment-settings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ commentsEnabled: true, commentsLocked: false });
      expect(res.status).toBe(200);
    });

    it('should return 404 for non-existent article', async () => {
      const res = await request(app)
        .patch('/api/articles/99999/comment-settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ commentsEnabled: false });
      expect(res.status).toBe(404);
    });
  });

  // ─── PATCH /api/polls/:id/comment-settings ────────────────────────────────

  describe('PATCH /api/polls/:id/comment-settings', () => {
    it('should allow poll creator to update comment settings', async () => {
      const res = await request(app)
        .patch(`/api/polls/${testPollId}/comment-settings`)
        .set('Authorization', `Bearer ${authorToken}`)
        .set(csrfHeaders(authorUserId))
        .send({ commentsEnabled: false });
      expect(res.status).toBe(200);
      expect(res.body.data.commentsEnabled).toBe(false);
    });

    it('should deny settings update to non-creator non-privileged user', async () => {
      const res = await request(app)
        .patch(`/api/polls/${testPollId}/comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ commentsEnabled: true });
      expect(res.status).toBe(403);
    });

    it('should allow admin to update poll comment settings', async () => {
      const res = await request(app)
        .patch(`/api/polls/${testPollId}/comment-settings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ commentsEnabled: true, commentsLocked: false });
      expect(res.status).toBe(200);
    });

    it('should return 404 for non-existent poll', async () => {
      const res = await request(app)
        .patch('/api/polls/99999/comment-settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ commentsEnabled: false });
      expect(res.status).toBe(404);
    });
  });

  // ─── PATCH /api/users/:id/profile-comment-settings ───────────────────────

  describe('PATCH /api/users/:id/profile-comment-settings', () => {
    it('should allow user to update their own profile comment settings', async () => {
      const res = await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileCommentsEnabled: false, profileCommentsLocked: true });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profileCommentsEnabled).toBe(false);
      expect(res.body.data.profileCommentsLocked).toBe(true);
    });

    it('should deny update to another user', async () => {
      const res = await request(app)
        .patch(`/api/users/${authorUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileCommentsEnabled: false });
      expect(res.status).toBe(403);
    });

    it('should allow admin to update any user profile comment settings', async () => {
      const res = await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ profileCommentsEnabled: true, profileCommentsLocked: false });
      expect(res.status).toBe(200);
    });

    it('should return 404 for non-existent user', async () => {
      const res = await request(app)
        .patch('/api/users/99999/profile-comment-settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ profileCommentsEnabled: false });
      expect(res.status).toBe(404);
    });

    it('should block profile comments when profileCommentsEnabled=false', async () => {
      // viewerUserId has disabled comments now — wait, we re-enabled above.
      // Let's disable again for this test.
      await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileCommentsEnabled: false });

      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${authorToken}`)
        .set(csrfHeaders(authorUserId))
        .send({ entityType: 'user_profile', entityId: viewerUserId, body: 'Disabled comment' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/disabled/i);

      // Re-enable for subsequent tests
      await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileCommentsEnabled: true, profileCommentsLocked: false });
    });
    it('should allow user to update profileVisibility via profile settings', async () => {
      const res = await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileVisibility: 'hidden' });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profileVisibility).toBe('hidden');

      // Restore visibility
      await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileVisibility: 'registered' });
    });

    it('should update all three profile settings at once', async () => {
      const res = await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileCommentsEnabled: true, profileCommentsLocked: false, profileVisibility: 'registered' });
      expect(res.status).toBe(200);
      expect(res.body.data.profileCommentsEnabled).toBe(true);
      expect(res.body.data.profileCommentsLocked).toBe(false);
      expect(res.body.data.profileVisibility).toBe('registered');
    });

    it('should exclude hidden users from search results', async () => {
      // Set viewer as hidden
      await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileVisibility: 'hidden' });

      const res = await request(app)
        .get('/api/auth/users/search')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ search: 'viewer' });
      expect(res.status).toBe(200);
      const ids = (res.body.data?.users || []).map((u) => u.id);
      expect(ids).not.toContain(viewerUserId);

      // Restore visibility
      await request(app)
        .patch(`/api/users/${viewerUserId}/profile-comment-settings`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ profileVisibility: 'registered' });
    });
  });

  describe('Max depth enforcement (depth=5)', () => {
    it('should reject a reply that would exceed max depth', async () => {
      // Re-unlock the article for this test
      await request(app)
        .patch(`/api/articles/${testArticleId}/comment-settings`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeaders(adminUserId))
        .send({ commentsEnabled: true, commentsLocked: false });

      // Build a chain: depth 1 -> 2 -> 3 -> 4 -> 5
      let parentId = null;
      for (let depth = 1; depth <= 5; depth++) {
        const payload = { entityType: 'article', entityId: testArticleId, body: `Depth ${depth}` };
        if (parentId) payload.parentId = parentId;
        const res = await request(app)
          .post('/api/comments')
          .set('Authorization', `Bearer ${viewerToken}`)
          .set(csrfHeaders(viewerUserId))
          .send(payload);
        expect(res.status).toBe(201);
        parentId = res.body.data.comment.id;
      }

      // Depth 6 should be rejected
      const res = await request(app)
        .post('/api/comments')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set(csrfHeaders(viewerUserId))
        .send({ entityType: 'article', entityId: testArticleId, parentId, body: 'Too deep' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/depth/i);
    });
  });
});
