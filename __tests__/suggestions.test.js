/**
 * Suggestions & Solutions API Tests
 *
 * Tests cover:
 *  - Creating suggestions (auth required)
 *  - Creating solutions (auth required)
 *  - Upvote/downvote behavior: create, change, toggle-off
 *  - Uniqueness constraint (no duplicate votes)
 *  - Score aggregation correctness
 *  - Ordering: solutions sorted by score desc
 *  - Permissions: unauthenticated requests rejected
 */

const request = require('supertest');
const {
  sequelize,
  User,
  Location,
  Organization,
  Suggestion,
  Solution,
  SuggestionVote
} = require('../src/models');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../src/config/securityHeaders');

const authRoutes = require('../src/routes/authRoutes');
const suggestionRoutes = require('../src/routes/suggestionRoutes');
const solutionRoutes = require('../src/routes/solutionRoutes');

// Set test env vars
process.env.JWT_SECRET = 'test-jwt-secret-suggestions';
process.env.NODE_ENV = 'test';

// Build minimal test app
const app = express();
app.set('trust proxy', true);
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/suggestions', suggestionRoutes);
app.use('/api/solutions', solutionRoutes);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const { storeCsrfToken } = require('../src/utils/csrf');

function csrfHeadersFor(token, userId) {
  storeCsrfToken(token, userId);
  return {
    Cookie: [`csrf_token=${token}`],
    'x-csrf-token': token
  };
}

async function registerAndLogin(appInstance, username, role = 'viewer') {
  await User.create({
    emailVerified: true,
    username,
    email: `${username}@test.com`,
    password: 'Test1234!',
    role
  });
  const user = await User.findOne({ where: { username } });
  const loginRes = await request(appInstance)
    .post('/api/auth/login')
    .send({ email: `${username}@test.com`, password: 'Test1234!' });
  const authCookie = loginRes.headers['set-cookie']?.find((c) =>
    c.startsWith('auth_token=')
  );
  const token = authCookie?.split(';')[0].replace('auth_token=', '');
  return { token, id: user.id };
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe('Suggestions & Solutions API Tests', () => {
  let user1Token, user1Id;
  let user2Token, user2Id;
  let adminToken, adminId;
  let moderatorToken, moderatorId;

  let testSuggestionId;
  let testSolutionId;

  const csrf1 = 'csrf-suggestions-user1';
  const csrf2 = 'csrf-suggestions-user2';
  const csrfAdmin = 'csrf-suggestions-admin';
  const csrfMod = 'csrf-suggestions-mod';

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    ({ token: user1Token, id: user1Id } = await registerAndLogin(app, 'sug_user1', 'viewer'));
    ({ token: user2Token, id: user2Id } = await registerAndLogin(app, 'sug_user2', 'viewer'));
    ({ token: adminToken, id: adminId } = await registerAndLogin(app, 'sug_admin', 'admin'));
    ({ token: moderatorToken, id: moderatorId } = await registerAndLogin(app, 'sug_mod', 'moderator'));
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── GET /api/suggestions (list) ────────────────────────────────────────────

  describe('GET /api/suggestions', () => {
    it('should return an empty list when no suggestions exist', async () => {
      const res = await request(app).get('/api/suggestions');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual([]);
    });

    it('should be accessible without authentication', async () => {
      const res = await request(app).get('/api/suggestions');
      expect(res.status).toBe(200);
    });

    it('includes organization metadata for official organization suggestions in the public feed', async () => {
      const organization = await Organization.create({
        name: 'Public Feed Organization',
        slug: 'public-feed-organization',
        type: 'organization',
        logo: 'https://example.com/org-logo.png',
        isPublic: true,
        createdByUserId: adminId
      });

      const officialSuggestion = await Suggestion.create({
        title: 'Public official organization suggestion',
        body: 'Official suggestions should expose organization identity in public feeds.',
        type: 'idea',
        status: 'open',
        visibility: 'public',
        voteRestriction: 'authenticated',
        authorId: user1Id,
        organizationId: organization.id,
        isOfficialPost: true,
        hideCreator: false
      });

      const res = await request(app).get('/api/suggestions');
      expect(res.status).toBe(200);
      const item = res.body.data.find((s) => s.id === officialSuggestion.id);
      expect(item).toBeTruthy();
      expect(item.organization).toMatchObject({
        id: organization.id,
        name: 'Public Feed Organization',
        slug: 'public-feed-organization',
        type: 'organization',
        logo: 'https://example.com/org-logo.png',
        isVerified: false
      });
    });

    it('includes organization metadata for organization-backed public suggestions even when not flagged as official', async () => {
      const organization = await Organization.create({
        name: 'Public Feed Party',
        slug: 'public-feed-party',
        type: 'party',
        logo: 'https://example.com/party-logo.png',
        isPublic: true,
        createdByUserId: adminId
      });

      const orgSuggestion = await Suggestion.create({
        title: 'Public party suggestion',
        body: 'Organization-backed public suggestions should still expose organization identity.',
        type: 'idea',
        status: 'open',
        visibility: 'public',
        voteRestriction: 'authenticated',
        authorId: user1Id,
        organizationId: organization.id,
        isOfficialPost: false,
        hideCreator: true
      });

      const res = await request(app).get('/api/suggestions');
      expect(res.status).toBe(200);
      const item = res.body.data.find((s) => s.id === orgSuggestion.id);
      expect(item).toBeTruthy();
      expect(item.organizationId).toBe(organization.id);
      expect(item.isOfficialPost).toBe(false);
      expect(item.organization).toMatchObject({
        id: organization.id,
        name: 'Public Feed Party',
        slug: 'public-feed-party',
        type: 'party',
        logo: 'https://example.com/party-logo.png',
        isVerified: false
      });
    });
  });

  // ─── POST /api/suggestions ───────────────────────────────────────────────────

  describe('POST /api/suggestions', () => {
    it('should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .send({ title: 'Need a park', body: 'We need a new park here.', type: 'idea' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject request with missing title', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ body: 'We need a new park here.', type: 'idea' });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject request with too-short title', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ title: 'Hi', body: 'We need a new park here.', type: 'idea' });
      expect(res.status).toBe(400);
    });

    it('should reject request with missing body', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ title: 'Need a park', type: 'idea' });
      expect(res.status).toBe(400);
    });

    it('should reject invalid type', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ title: 'Need a park', body: 'We need a new park here with space.', type: 'banana' });
      expect(res.status).toBe(400);
    });

    it('should reject locals-only voting without a location', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Local-only voting needs a place',
          body: 'This should not be created because local voting has no location.',
          type: 'idea',
          voteRestriction: 'locals_only'
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Location is required');
    });

    it('should create a suggestion when authenticated', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ title: 'Need a park', body: 'We need a new park in our neighbourhood.', type: 'idea' });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        title: 'Need a park',
        type: 'idea',
        status: 'open',
        score: 0,
        myVote: null
      });
      testSuggestionId = res.body.data.id;
      expect(testSuggestionId).toBeTruthy();
    });

    it('should create a map-pinned local issue suggestion', async () => {
      const location = await Location.create({
        name: 'Pinned Issue Municipality',
        type: 'municipality',
        slug: 'pinned-issue-municipality'
      });
      const declaration = await require('../src/models').MunicipalDeclaration.create({
        userId: user1Id, locationId: location.id, kind: 'resident', status: 'declared', slot: 'current', declaredAt: new Date(),
      });

      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Large pothole near school',
          body: 'There is a large pothole near the school entrance.',
          type: 'problem',
          locationId: location.id,
          visibility: 'public',
          voteRestriction: 'locals_only',
          mapLat: 37.98381,
          mapLng: 23.72754,
          mapIssueType: 'pothole'
        });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        type: 'problem',
        locationId: location.id,
        voteRestriction: 'locals_only',
        mapIssueType: 'pothole'
      });
      expect(Number(res.body.data.mapLat)).toBeCloseTo(37.98381);
      expect(Number(res.body.data.mapLng)).toBeCloseTo(23.72754);
      await declaration.destroy();
    });

    it('should reject incomplete map pins', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Incomplete map issue',
          body: 'This map issue is missing a longitude value.',
          type: 'problem',
          mapLat: 37.98381
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('both latitude and longitude');
    });

    it('should set authorId to the authenticated user', async () => {
      const suggestion = await Suggestion.findByPk(testSuggestionId);
      expect(suggestion.authorId).toBe(user1Id);
    });

    it('should default status to open', async () => {
      const suggestion = await Suggestion.findByPk(testSuggestionId);
      expect(suggestion.status).toBe('open');
    });

    it('should default hideCreator to false', async () => {
      const suggestion = await Suggestion.findByPk(testSuggestionId);
      expect(suggestion.hideCreator).toBe(false);
    });

    it('should persist hideCreator when provided', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Anonymous infrastructure suggestion',
          body: 'Let us discuss this without exposing my profile publicly.',
          type: 'idea',
          hideCreator: true
        });
      expect(res.status).toBe(201);
      expect(res.body.data.hideCreator).toBe(true);
      expect(res.body.data.author?.id).toBe(user1Id);

      const suggestion = await Suggestion.findByPk(res.body.data.id);
      expect(suggestion.hideCreator).toBe(true);
    });
  });

  // ─── GET /api/suggestions/:id ────────────────────────────────────────────────

  describe('GET /api/suggestions/:id', () => {
    it('should return 404 for non-existent suggestion', async () => {
      const res = await request(app).get('/api/suggestions/999999');
      expect(res.status).toBe(404);
    });

    it('should return 400 for invalid id', async () => {
      const res = await request(app).get('/api/suggestions/abc');
      expect(res.status).toBe(400);
    });

    it('should return the suggestion with score and solutions', async () => {
      const res = await request(app).get(`/api/suggestions/${testSuggestionId}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        id: testSuggestionId,
        score: 0,
        myVote: null,
        solutions: []
      });
    });
  });

  // ─── POST /api/suggestions/:id/solutions ─────────────────────────────────────

  describe('POST /api/suggestions/:id/solutions', () => {
    it('should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/solutions`)
        .send({ body: 'Build a community garden here.' });
      expect(res.status).toBe(401);
    });

    it('should reject short body', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/solutions`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ body: 'Too short' });
      expect(res.status).toBe(400);
    });

    it('should create a solution under the suggestion', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/solutions`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ body: 'Build a community garden and add some benches for residents.' });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({ score: 0, myVote: null });
      testSolutionId = res.body.data.id;
      expect(testSolutionId).toBeTruthy();
    });

    it('should return 404 for non-existent suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions/999999/solutions')
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ body: 'This solution is for a missing suggestion.' });
      expect(res.status).toBe(404);
    });
  });

  // ─── POST /api/suggestions/:id/vote ──────────────────────────────────────────

  describe('Suggestion voting', () => {
    it('should reject unauthenticated vote with 401', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .send({ value: 1 });
      expect(res.status).toBe(401);
    });

    it('should reject invalid vote value', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 5 });
      expect(res.status).toBe(400);
    });

    it('should upvote a suggestion (score becomes 1)', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.score).toBe(1);
      expect(res.body.data.myVote).toBe(1);
    });

    it('should let a suggestion voter show their name publicly', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1, identityVisibility: 'public' });

      expect(res.status).toBe(200);
      expect(res.body.data.myVote).toBe(1);
      expect(res.body.data.myVoteIdentityVisibility).toBe('public');
      expect(res.body.data.publicVoters.up.some((voter) => voter.id === user1Id)).toBe(true);
    });

    it('should change upvote to downvote (score becomes -1)', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: -1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(-1);
      expect(res.body.data.myVote).toBe(-1);
    });

    it('should toggle off by voting same value again (score becomes 0)', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: -1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(0);
      expect(res.body.data.myVote).toBeNull();
    });

    it('should enforce one vote per user (no duplicate votes in DB)', async () => {
      // user1 upvotes
      await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });

      // Try to insert a duplicate vote directly in DB – should fail
      let threw = false;
      try {
        await SuggestionVote.create({
          userId: user1Id,
          targetType: 'suggestion',
          targetId: testSuggestionId,
          value: 1
        });
      } catch {
        threw = true;
      }
      expect(threw).toBe(true);
    });

    it('should aggregate scores from multiple voters correctly', async () => {
      // user1 already voted +1 above; user2 also upvotes → score should be 2
      const res = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(2);
    });

    it('should reflect myVote correctly for caller when fetching suggestion', async () => {
      // user1 has +1, user2 has +1
      const res = await request(app)
        .get(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Cookie', [`auth_token=${user1Token}`]);
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(2);
      expect(res.body.data.myVote).toBe(1);
    });
  });

  // ─── POST /api/solutions/:id/vote ─────────────────────────────────────────────

  describe('Solution voting', () => {
    it('should reject unauthenticated vote on solution with 401', async () => {
      const res = await request(app)
        .post(`/api/solutions/${testSolutionId}/vote`)
        .send({ value: 1 });
      expect(res.status).toBe(401);
    });

    it('should upvote a solution', async () => {
      const res = await request(app)
        .post(`/api/solutions/${testSolutionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(1);
      expect(res.body.data.myVote).toBe(1);
    });

    it('should downvote a solution (change vote)', async () => {
      const res = await request(app)
        .post(`/api/solutions/${testSolutionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: -1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(-1);
      expect(res.body.data.myVote).toBe(-1);
    });

    it('should toggle off solution vote', async () => {
      const res = await request(app)
        .post(`/api/solutions/${testSolutionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: -1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(0);
      expect(res.body.data.myVote).toBeNull();
    });

    it('should return 404 when voting on non-existent solution', async () => {
      const res = await request(app)
        .post('/api/solutions/999999/vote')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      expect(res.status).toBe(404);
    });
  });

  // ─── Solutions sorted by score desc ───────────────────────────────────────────

  describe('Solutions sorted by score descending', () => {
    let solLowId, solHighId;

    beforeAll(async () => {
      // Create two more solutions
      const res1 = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/solutions`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ body: 'Low-score solution: just plant some trees along the road.' });
      solLowId = res1.body.data.id;

      const res2 = await request(app)
        .post(`/api/suggestions/${testSuggestionId}/solutions`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ body: 'High-score solution: build a full community centre with amenities.' });
      solHighId = res2.body.data.id;

      // Give solHighId +2 votes, solLowId +1 vote
      await request(app)
        .post(`/api/solutions/${solHighId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      await request(app)
        .post(`/api/solutions/${solHighId}/vote`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ value: 1 });
      await request(app)
        .post(`/api/solutions/${solLowId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
    });

    it('should return solutions sorted by score desc in suggestion detail', async () => {
      const res = await request(app).get(`/api/suggestions/${testSuggestionId}`);
      expect(res.status).toBe(200);
      const solutions = res.body.data.solutions;
      expect(solutions.length).toBeGreaterThanOrEqual(2);
      // Verify descending order
      for (let i = 0; i < solutions.length - 1; i++) {
        expect(solutions[i].score).toBeGreaterThanOrEqual(solutions[i + 1].score);
      }
    });

    it('should return solutions sorted by score desc via /solutions endpoint', async () => {
      const res = await request(app).get(`/api/suggestions/${testSuggestionId}/solutions`);
      expect(res.status).toBe(200);
      const solutions = res.body.data;
      expect(solutions.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < solutions.length - 1; i++) {
        expect(solutions[i].score).toBeGreaterThanOrEqual(solutions[i + 1].score);
      }
    });

    it('should have the highest-score solution first', async () => {
      const res = await request(app).get(`/api/suggestions/${testSuggestionId}/solutions`);
      expect(res.status).toBe(200);
      const solutions = res.body.data;
      const topSol = solutions.find((s) => s.id === solHighId);
      expect(topSol).toBeTruthy();
      expect(solutions[0].id).toBe(solHighId);
    });
  });

  // ─── PATCH /api/suggestions/:id ──────────────────────────────────────────────

  describe('PATCH /api/suggestions/:id', () => {
    it('should reject unauthenticated updates', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .send({ status: 'under_review' });
      expect(res.status).toBe(401);
    });

    it('should reject update by non-owner non-admin', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ status: 'under_review' });
      expect(res.status).toBe(403);
    });

    it('should allow owner to update suggestion', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ status: 'under_review' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('under_review');
    });

    it('should reject update to locals-only voting without a location', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ locationId: null, voteRestriction: 'locals_only' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Location is required');
    });

    it('should allow admin to update any suggestion', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeadersFor(csrfAdmin, adminId))
        .send({ status: 'implemented' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('implemented');
    });

    it('should allow owner to toggle hideCreator', async () => {
      const res = await request(app)
        .patch(`/api/suggestions/${testSuggestionId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ hideCreator: true });
      expect(res.status).toBe(200);
      expect(res.body.data.hideCreator).toBe(true);

      const suggestion = await Suggestion.findByPk(testSuggestionId);
      expect(suggestion.hideCreator).toBe(true);
    });
  });

  describe('Suggestion creator anonymity', () => {
    let hiddenSuggestionId;

    beforeAll(async () => {
      const createRes = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Hidden creator suggestion',
          body: 'The creator should be hidden from guests and other authenticated users.',
          type: 'idea',
          hideCreator: true
        });
      hiddenSuggestionId = createRes.body.data.id;
    });

    it('hides author in detail for guests when hideCreator is true', async () => {
      const res = await request(app).get(`/api/suggestions/${hiddenSuggestionId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.hideCreator).toBe(true);
      expect(res.body.data.author).toBeNull();
    });

    it('hides author in detail for non-owner authenticated users when hideCreator is true', async () => {
      const res = await request(app)
        .get(`/api/suggestions/${hiddenSuggestionId}`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set('Cookie', [`auth_token=${user2Token}`]);
      expect(res.status).toBe(200);
      expect(res.body.data.author).toBeNull();
    });

    it('shows author in detail for owner when hideCreator is true', async () => {
      const res = await request(app)
        .get(`/api/suggestions/${hiddenSuggestionId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Cookie', [`auth_token=${user1Token}`]);
      expect(res.status).toBe(200);
      expect(res.body.data.author?.id).toBe(user1Id);
    });

    it('shows author in detail for admins and moderators when hideCreator is true', async () => {
      const adminRes = await request(app)
        .get(`/api/suggestions/${hiddenSuggestionId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', [`auth_token=${adminToken}`]);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.data.author?.id).toBe(user1Id);

      const modRes = await request(app)
        .get(`/api/suggestions/${hiddenSuggestionId}`)
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set('Cookie', [`auth_token=${moderatorToken}`]);
      expect(modRes.status).toBe(200);
      expect(modRes.body.data.author?.id).toBe(user1Id);
    });

    it('shows anonymous posts in general lists without identifying them via author filters', async () => {
      for (const token of [null, user2Token]) {
        const list = path => {
          const req = request(app).get(path);
          return token ? req.set('Authorization', `Bearer ${token}`) : req;
        };
        const results = await list('/api/suggestions?search=Hidden%20creator%20suggestion').expect(200);
        const hidden = results.body.data.find(item => item.id === hiddenSuggestionId);
        expect(hidden.author).toBeNull();
        expect(hidden).not.toHaveProperty('authorId');
        const byAuthor = await list(`/api/suggestions?authorId=${user1Id}`).expect(200);
        expect(byAuthor.body.data.some(item => item.id === hiddenSuggestionId)).toBe(false);
      }

      const ownerRes = await request(app)
        .get(`/api/suggestions?authorId=${user1Id}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Cookie', [`auth_token=${user1Token}`]);
      expect(ownerRes.status).toBe(200);
      const ownerHidden = ownerRes.body.data.find((item) => item.id === hiddenSuggestionId);
      expect(ownerHidden).toBeTruthy();
      expect(ownerHidden.author?.id).toBe(user1Id);
    });
  });

  // ─── GET /api/suggestions filtering and pagination ───────────────────────────

  describe('GET /api/suggestions (filters & pagination)', () => {
    beforeAll(async () => {
      // Create a few more suggestions for filter testing
      await Suggestion.create({
        title: 'Fix the broken road near school',
        body: 'The road near the school has multiple large potholes that need urgent repair.',
        type: 'problem',
        status: 'open',
        authorId: user2Id
      });
      await Suggestion.create({
        title: 'Add a bus stop on main street',
        body: 'We need a dedicated bus stop with shelter on the main street.',
        type: 'location_suggestion',
        status: 'open',
        authorId: user1Id
      });
    });

    it('should filter by type', async () => {
      const res = await request(app).get('/api/suggestions?type=problem');
      expect(res.status).toBe(200);
      expect(res.body.data.every((s) => s.type === 'problem')).toBe(true);
    });

    it('should filter by status', async () => {
      const res = await request(app).get('/api/suggestions?status=open');
      expect(res.status).toBe(200);
      expect(res.body.data.every((s) => s.status === 'open')).toBe(true);
    });

    it('should ignore unknown filter type gracefully', async () => {
      const res = await request(app).get('/api/suggestions?type=banana');
      expect(res.status).toBe(200);
      // Unknown type is silently ignored; returns all
      expect(res.body.data).toBeInstanceOf(Array);
    });

    it('should return pagination metadata', async () => {
      const res = await request(app).get('/api/suggestions?limit=2&page=1');
      expect(res.status).toBe(200);
      expect(res.body.pagination).toMatchObject({
        page: 1,
        limit: 2,
        total: expect.any(Number),
        totalPages: expect.any(Number)
      });
    });

    it('should sort by newest by default', async () => {
      const res = await request(app).get('/api/suggestions?sort=newest');
      expect(res.status).toBe(200);
      const dates = res.body.data.map((s) => new Date(s.createdAt).getTime());
      for (let i = 0; i < dates.length - 1; i++) {
        expect(dates[i]).toBeGreaterThanOrEqual(dates[i + 1]);
      }
    });

    it('should sort by top (score desc)', async () => {
      const res = await request(app).get('/api/suggestions?sort=top');
      expect(res.status).toBe(200);
      const scores = res.body.data.map((s) => s.score);
      for (let i = 0; i < scores.length - 1; i++) {
        expect(scores[i]).toBeGreaterThanOrEqual(scores[i + 1]);
      }
    });
  });

  describe('Suggestion visibility and vote restrictions', () => {
    let parentLocationId;
    let childLocationId;
    let outsiderLocationId;
    let parentSuggestionId;
    let localsOnlySuggestionId;
    let privateSuggestionId;

    beforeAll(async () => {
      const country = await Location.create({ name: 'Greece', type: 'country', slug: 'greece-test-sug' });
      const prefecture = await Location.create({ name: 'Attica', type: 'prefecture', slug: 'attica-test-sug', parent_id: country.id });
      const municipality = await Location.create({ name: 'Athens', type: 'municipality', slug: 'athens-test-sug', parent_id: prefecture.id });
      const outsiderMunicipality = await Location.create({ name: 'Patra', type: 'municipality', slug: 'patra-test-sug', parent_id: prefecture.id });

      parentLocationId = country.id;
      childLocationId = municipality.id;
      outsiderLocationId = outsiderMunicipality.id;

      await User.update({ homeLocationId: childLocationId }, { where: { id: user1Id } });
      await require('../src/models').MunicipalDeclaration.create({
        userId: user1Id, kind: 'resident', locationId: childLocationId, status: 'declared', slot: 'current', declaredAt: new Date(),
      });
      await User.update({ homeLocationId: outsiderLocationId }, { where: { id: user2Id } });

      const parentCreate = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Country-level planning issue',
          body: 'This suggestion is directly linked to the parent location only.',
          type: 'problem',
          locationId: parentLocationId,
          visibility: 'public'
        });

      parentSuggestionId = parentCreate.body.data.id;

      const localsCreate = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Local traffic issue',
          body: 'Need better traffic management in our local area urgently.',
          type: 'problem',
          locationId: childLocationId,
          visibility: 'public',
          voteRestriction: 'locals_only'
        });

      localsOnlySuggestionId = localsCreate.body.data.id;

      const privateCreate = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          locationId: childLocationId,
          title: 'Private planning thread',
          body: 'This should be visible only to authenticated users for planning.',
          type: 'idea',
          visibility: 'private'
        });

      privateSuggestionId = privateCreate.body.data.id;
    });

    it('should include voteRestriction in create response', async () => {
      const res = await request(app).get(`/api/suggestions/${localsOnlySuggestionId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.voteRestriction).toBe('locals_only');
      expect(res.body.data.visibility).toBe('public');
    });

    it('should hide private suggestions from unauthenticated listing', async () => {
      const res = await request(app).get('/api/suggestions');
      expect(res.status).toBe(200);
      const ids = res.body.data.map((s) => s.id);
      expect(ids).not.toContain(privateSuggestionId);
    });

    it('should allow authenticated listing to include private suggestions', async () => {
      const res = await request(app)
        .get('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Cookie', [`auth_token=${user1Token}`]);
      expect(res.status).toBe(200);
      const ids = res.body.data.map((s) => s.id);
      expect(ids).toContain(privateSuggestionId);
    });

    it('should filter by parent location without including descendant-tagged suggestions', async () => {
      const res = await request(app).get(`/api/suggestions?locationId=${parentLocationId}`);
      expect(res.status).toBe(200);
      const ids = res.body.data.map((s) => s.id);
      expect(ids).toContain(parentSuggestionId);
      expect(ids).not.toContain(localsOnlySuggestionId);
    });

    it('lists only public descendant proposals with their original area in the broader location feed', async () => {
      const res = await request(app)
        .get(`/api/suggestions?locationId=${parentLocationId}&locationScope=descendants`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.map(item => item.id)).toEqual([localsOnlySuggestionId]);
      expect(res.body.data[0].location).toMatchObject({ id: childLocationId, type: 'municipality' });
    });

    it('searches public proposals at the selected location and its descendants', async () => {
      const res = await request(app)
        .get('/api/suggestions')
        .query({ locationId: parentLocationId, locationScope: 'tree', publicOnly: true, search: 'issue' })
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.map(item => item.id).sort()).toEqual([parentSuggestionId, localsOnlySuggestionId].sort());

      const privateSearch = await request(app)
        .get('/api/suggestions')
        .query({ locationId: parentLocationId, locationScope: 'tree', publicOnly: true, search: 'Private planning thread' })
        .set('Authorization', `Bearer ${user1Token}`);
      expect(privateSearch.status).toBe(200);
      expect(privateSearch.body.data).toEqual([]);
    });

    it('should deny vote on locals_only suggestion for non-local user', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${localsOnlySuggestionId}/vote`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ value: 1 });
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should allow vote on locals_only suggestion for local user', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${localsOnlySuggestionId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.myVote).toBe(1);
    });

    it('applies voter verification to solutions and locks the proposal rules after a solution vote', async () => {
      const { MunicipalDeclaration, Solution } = require('../src/models');
      const author = req => req.set('Authorization', 'Bearer ' + user1Token).set(csrfHeadersFor(csrf1, user1Id));
      const created = await author(request(app).post('/api/suggestions')).send({
        title: 'Municipal planning proposal', body: 'Discuss the proposed changes to municipal planning.',
        type: 'problem', locationId: childLocationId, voteRestriction: 'locals_only',
        localAudience: 'voter', requireModeratorVerification: true,
      }).expect(201);
      const suggestionId = created.body.data.id;
      const solution = await Solution.create({ suggestionId, body: 'Proposed solution', authorId: user1Id });
      const url = '/api/solutions/' + solution.id + '/vote';
      await author(request(app).post(url)).send({ value: 1 }).expect(403);
      const declaration = await MunicipalDeclaration.create({
        userId: user2Id, kind: 'voter', locationId: childLocationId, status: 'pending', slot: 'current', declaredAt: new Date(),
      });
      const vote = () => request(app).post(url).set('Authorization', 'Bearer ' + user2Token)
        .set(csrfHeadersFor(csrf2, user2Id)).send({ value: 1 });
      await vote().expect(403);
      await declaration.update({ status: 'confirmed' });
      await vote().expect(200);
      await author(request(app).patch('/api/suggestions/' + suggestionId)).send({ localAudience: 'both' }).expect(409);
    });
  });

  // ─── problem_request type — flows ────────────────────────────────────────────

  describe('problem_request type — flows', () => {
    let problemRequestId;
    let ideaSuggestionId;

    it('should allow any authenticated user to create a problem_request suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Ποιο είναι το μεγαλύτερο πρόβλημα;',
          body: 'Πείτε μας ποιο είναι το μεγαλύτερο πρόβλημα στη γειτονιά σας.',
          type: 'problem_request'
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.type).toBe('problem_request');
      problemRequestId = res.body.data.id;
    });

    it('should allow admin to create a problem_request suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${adminToken}`)
        .set(csrfHeadersFor(csrfAdmin, adminId))
        .send({
          title: 'Ποιο είναι το μεγαλύτερο πρόβλημα στην πόλη;',
          body: 'Θέλουμε να ακούσουμε τα μεγαλύτερα προβλήματα που αντιμετωπίζετε.',
          type: 'problem_request'
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.type).toBe('problem_request');
    });

    it('should allow moderator to create a problem_request suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${moderatorToken}`)
        .set(csrfHeadersFor(csrfMod, moderatorId))
        .send({
          title: 'Μοιραστείτε τα προβλήματα της γειτονιάς σας',
          body: 'Αναφέρετε τα βασικά ζητήματα που αντιμετωπίζετε στην περιοχή σας.',
          type: 'problem_request'
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.type).toBe('problem_request');
    });

    it('should allow any user to create an idea suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({
          title: 'Ιδέα για νέο πάρκο στην πόλη',
          body: 'Θα ήθελα να προτείνω τη δημιουργία ενός νέου πάρκου στο κέντρο.',
          type: 'idea'
        });
      expect(res.status).toBe(201);
      expect(res.body.data.type).toBe('idea');
      ideaSuggestionId = res.body.data.id;
    });

    it('should allow any user to create a problem suggestion', async () => {
      const res = await request(app)
        .post('/api/suggestions')
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({
          title: 'Πρόβλημα με τα σκουπίδια στην πλατεία',
          body: 'Τα σκουπίδια δεν μαζεύονται εδώ και δύο εβδομάδες στην κεντρική πλατεία.',
          type: 'problem'
        });
      expect(res.status).toBe(201);
      expect(res.body.data.type).toBe('problem');
      expect(res.body.data.id).toBeTruthy();
    });

    it('should allow users to add responses to a problem_request suggestion', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${problemRequestId}/solutions`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ body: 'Το μεγαλύτερο πρόβλημα είναι η έλλειψη φωτισμού στους δρόμους.' });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('should allow users to add responses to an idea suggestion', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${ideaSuggestionId}/solutions`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ body: 'Εξαιρετική ιδέα! Το πάρκο θα βελτίωνε σημαντικά τη ζωή στην πόλη.' });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('should allow users to vote on a problem_request suggestion', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${problemRequestId}/vote`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set(csrfHeadersFor(csrf1, user1Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(1);
      expect(res.body.data.myVote).toBe(1);
    });

    it('should allow users to vote on an idea suggestion', async () => {
      const res = await request(app)
        .post(`/api/suggestions/${ideaSuggestionId}/vote`)
        .set('Authorization', `Bearer ${user2Token}`)
        .set(csrfHeadersFor(csrf2, user2Id))
        .send({ value: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.score).toBe(1);
    });

    it('should filter by problem_request type', async () => {
      const res = await request(app).get('/api/suggestions?type=problem_request');
      expect(res.status).toBe(200);
      expect(res.body.data.every((s) => s.type === 'problem_request')).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });

    it('should filter by idea type', async () => {
      const res = await request(app).get('/api/suggestions?type=idea');
      expect(res.status).toBe(200);
      expect(res.body.data.every((s) => s.type === 'idea')).toBe(true);
    });

    it('should filter by problem type', async () => {
      const res = await request(app).get('/api/suggestions?type=problem');
      expect(res.status).toBe(200);
      expect(res.body.data.every((s) => s.type === 'problem')).toBe(true);
    });
  });

  describe('Verified participation and first external link review', () => {
    const submit = (path, body, method = 'post') => request(app)[method]('/api/suggestions' + path)
      .set('Authorization', 'Bearer ' + user2Token).set(csrfHeadersFor(csrf2, user2Id)).send(body);
    const list = () => request(app).get('/api/suggestions/link-reviews')
      .set('Authorization', 'Bearer ' + moderatorToken).expect(200);
    const review = (id, decision) => request(app).post('/api/suggestions/link-reviews/' + id)
      .set('Authorization', 'Bearer ' + adminToken).set(csrfHeadersFor(csrfAdmin, adminId)).send({ decision });
    const post = { title: 'Review this external link', body: 'See https://appofasi.gr.example.org/path' };

    it('checks verification on each signed-in request', async () => {
      await User.update({ emailVerified: false }, { where: { id: user2Id } });
      try {
        for (const path of ['', '/1/solutions', '/1/vote']) {
          const result = await submit(path, post).expect(403);
          expect(result.body.code).toBe('EMAIL_VERIFICATION_REQUIRED');
        }
      } finally {
        await User.update({ emailVerified: true }, { where: { id: user2Id } });
      }
    });

    it('keeps edits and solutions private until reviewed, including after a rejection', async () => {
      const original = await submit('', { ...post, body: 'Read https://appofasi.gr/suggestions' }).expect(201);
      const id = original.body.data.id;
      await submit('/' + id, { body: 'Read www.example.com here' }, 'patch').expect(202);
      expect((await Suggestion.findByPk(id)).body).toBe(original.body.data.body);
      const edit = (await list()).body.data.find(row => row.authorId === user2Id);
      await review(edit.id, 'reject').expect(200);
      await submit('/' + id + '/solutions', { body: 'Visit example.org today' }).expect(202);
      expect(await Solution.count({ where: { suggestionId: id } })).toBe(0);
      const solution = (await list()).body.data.find(row => row.authorId === user2Id);
      await review(solution.id, 'reject').expect(200);
    });

    it('publishes and audits a verified global admin’s own new links without granting lasting trust', async () => {
      const { token, id: adminAuthorId } = await registerAndLogin(app, 'link_admin_direct', 'admin');
      const send = (path, body, method = 'post') => request(app)[method]('/api/suggestions' + path)
        .set('Authorization', 'Bearer ' + token).set(csrfHeadersFor('csrf-link-admin-direct', adminAuthorId)).send(body);
      const audit = jest.spyOn(console, 'info').mockImplementation(() => {});
      try {
        const created = await send('', post).expect(201);
        const id = created.body.data.id;
        await send('/' + id, { body: 'New external source https://example.org/edit' }, 'patch').expect(200);
        const solution = await send('/' + id + '/solutions', { body: 'External source https://example.org/solution' }).expect(201);
        expect(audit).toHaveBeenCalledTimes(3);
        for (const [kind, publishedId] of [['suggestion', id], ['edit', id], ['solution', solution.body.data.id]]) {
          expect(audit).toHaveBeenCalledWith('[audit] admin_link_publication', expect.objectContaining({
            actorId: adminAuthorId, kind, publishedId, reviewId: null,
          }));
        }
        const { LinkReview } = require('../src/models');
        expect(await LinkReview.count({ where: { authorId: adminAuthorId } })).toBe(0);
        await User.update({ emailVerified: false }, { where: { id: adminAuthorId } });
        await send('', post).expect(403);
        await User.update({ role: 'regional_admin', emailVerified: true }, { where: { id: adminAuthorId } });
        await send('', { ...post, role: 'admin' }).expect(202);
        expect(audit).toHaveBeenCalledTimes(3);
      } finally {
        audit.mockRestore();
      }
    });

    it('allows only a verified global admin to approve their pending submission and keeps the exception role-scoped', async () => {
      const { token, id: authorId } = await registerAndLogin(app, 'link_staff_self_review', 'moderator');
      const send = (path, body) => request(app).post('/api/suggestions' + path)
        .set('Authorization', 'Bearer ' + token).set(csrfHeadersFor('csrf-link-staff-self', authorId)).send(body);
      const { LinkReview } = require('../src/models');
      await send('', { ...post, tags: ['admin-self-review'] }).expect(202);
      const row = await LinkReview.findOne({ where: { authorId, approved: false } });
      await send('/link-reviews/' + row.id, { decision: 'approve', role: 'admin' }).expect(403);
      await send('/link-reviews/' + row.id, { decision: 'reject' }).expect(403);
      expect(await Suggestion.count({ where: { authorId } })).toBe(0);
      await User.update({ role: 'admin', emailVerified: false }, { where: { id: authorId } });
      await send('/link-reviews/' + row.id, { decision: 'approve' }).expect(403);
      await User.update({ emailVerified: true }, { where: { id: authorId } });
      const audit = jest.spyOn(console, 'info').mockImplementation(() => {});
      try {
        await send('/link-reviews/' + row.id, { decision: 'reject' }).expect(403);
        await send('/link-reviews/' + row.id, { decision: 'approve' }).expect(200);
        await send('/link-reviews/' + row.id, { decision: 'approve' }).expect(404);
        const published = await Suggestion.findOne({ where: { authorId } });
        expect(published.body).toBe(post.body);
        expect(await Suggestion.count({ where: { authorId } })).toBe(1);
        expect(audit).toHaveBeenCalledWith('[audit] admin_link_publication', expect.objectContaining({
          actorId: authorId, kind: 'suggestion', publishedId: published.id, reviewId: row.id,
        }));
        expect(await LinkReview.count({ where: { authorId } })).toBe(0);
        await User.update({ role: 'moderator' }, { where: { id: authorId } });
        await send('', post).expect(202);
        expect(audit).toHaveBeenCalledTimes(1);
      } finally {
        audit.mockRestore();
      }
    });

    it('publishes once after staff approval and allows future links', async () => {
      const result = await submit('', { ...post, tags: ['reviewed'] }).expect(202);
      expect(result.body.pendingReview).toBe(true);
      expect(await Suggestion.count({ where: { body: post.body, authorId: user2Id } })).toBe(0);
      await request(app).get('/api/suggestions/link-reviews').set('Authorization', 'Bearer ' + user2Token).expect(403);
      const row = (await list()).body.data.find(item => item.authorId === user2Id);
      await submit('/link-reviews/' + row.id, { decision: 'approve' }).expect(403);
      await User.update({ emailVerified: false }, { where: { id: user2Id } });
      await review(row.id, 'approve').expect(409);
      await User.update({ emailVerified: true }, { where: { id: user2Id } });
      await review(row.id, 'approve').expect(200);
      await review(row.id, 'approve').expect(404);
      expect(await Suggestion.count({ where: { body: post.body, authorId: user2Id } })).toBe(1);
      await submit('', { ...post, title: 'Another link submission' }).expect(201);
    });
  });

  describe('Legislative initiatives', () => {
    const draft = {
      type: 'legislative_initiative',
      title: 'Citizen proposal for a new law',
      body: 'The current process is unclear.',
      legislation: {
        impact: 'Clear rules for everyone.',
        rationale: 'Citizens need a predictable process.',
        articles: [{ title: 'Scope', text: 'All requests are covered.' }],
        laws: [{ label: 'Article 1', law: 'law123', unit: '1' }],
      },
    };
    const send = (method, path, body, other = false) => request(app)[method]('/api/suggestions' + path)
      .set('Authorization', 'Bearer ' + (other ? user2Token : user1Token))
      .set(other ? csrfHeadersFor(csrf2, user2Id) : csrfHeadersFor(csrf1, user1Id))
      .send(body);

    it('validates the draft and filters initiatives by type and category', async () => {
      await send('post', '', { ...draft, visibility: 'private' }).expect(400);
      await send('post', '', { ...draft, legislation: { ...draft.legislation, articles: [] } }).expect(400);
      const created = await send('post', '', { ...draft, category: 'Health' }).expect(201);
      const result = await request(app).get('/api/suggestions?type=legislative_initiative&category=Health&sort=top').expect(200);
      expect(result.body.data).toEqual([expect.objectContaining({
        id: created.body.data.id, legislation: draft.legislation, supportCount: 0,
      })]);
    });

    it('preserves the original post, isolates votes and requires fresh support after edits', async () => {
      const post = await send('post', '', { title: draft.title, body: draft.body }).expect(201);
      const path = '/' + post.body.data.id;
      await send('post', path + '/vote', { value: 1 }, true).expect(200);
      await send('post', path + '/solutions', { body: 'Keep this conversation after conversion.' }, true).expect(201);
      await send('patch', path, draft, true).expect(403);
      await send('patch', path, draft).expect(200);
      const detail = async () => (await request(app).get('/api/suggestions' + path).expect(200)).body.data;
      const { supportRevision: revision, supportCount } = await detail();
      expect(supportCount).toBe(0);
      expect((await detail()).solutions[0].body).toBe('Keep this conversation after conversion.');
      await request(app).post('/api/suggestions' + path + '/support').send({ revision, supported: true }).expect(401);
      await send('patch', path, { type: 'idea' }).expect(400);
      await send('post', path + '/vote', { value: 1 }).expect(409);
      const support = supported => send('post', path + '/support', { revision, supported }, true);
      for (const enabled of [true, true, false, true]) {
        const result = await support(enabled).expect(200);
        expect(result.body.data.supportCount).toBe(Number(enabled));
      }
      await send('patch', path, { category: 'Education', legislation: draft.legislation }).expect(200);
      expect((await detail()).supportCount).toBe(1);
      await send('patch', path, { body: 'A completely different problem.' }).expect(200);
      expect((await detail()).supportCount).toBe(0);
      await support(true).expect(409);
      const next = await detail();
      await send('post', path + '/support', { revision: next.supportRevision, supported: true }, true).expect(200);
      expect((await detail()).supportCount).toBe(1);
    });
  });
});
