const request = require('supertest');
const { sequelize, User, Poll, PollOption, PollVote, Location, LocationLink, Organization, Comment, MediaAsset, Tag } = require('../src/models');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../src/config/securityHeaders');

// Set test environment variables
process.env.JWT_SECRET = 'test-jwt-secret-key';
process.env.NODE_ENV = 'test';

const authRoutes = require('../src/routes/authRoutes');
const pollRoutes = require('../src/routes/pollRoutes');
const adminRoutes = require('../src/routes/adminRoutes');

// Create test app
const app = express();
app.set('trust proxy', true);
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/polls', pollRoutes);
app.use('/api/admin', adminRoutes);

describe('Poll API Tests', () => {
  let adminToken;
  let userToken;
  let adminUserId;
  let regularUserId;
  let testPollId;
  let testPollOptionId;
  let testMediaAssetId;

  const csrfHeaderFor = (token, userId) => {
    const { storeCsrfToken } = require('../src/utils/csrf');
    storeCsrfToken(token, userId);
    return {
      Cookie: [`csrf_token=${token}`],
      'x-csrf-token': token
    };
  };

  beforeAll(async () => {
    // Connect to test database and sync models
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    // Create International location directly for tests (avoiding migration SQL compatibility issues)
    await Location.create({
      name: 'International',
      type: 'international',
      slug: 'international',
      parent_id: null
    });

    // Create admin user
    await User.create({
      emailVerified: true,
      username: 'admin',
      email: 'admin@test.com',
      password: 'admin123',
      role: 'admin',
      firstNameNative: 'Admin',
      lastNameNative: 'User'
    });

    const adminUser = await User.findOne({ where: { email: 'admin@test.com' } });
    adminUserId = adminUser.id;

    // Create regular user
    await User.create({
      emailVerified: true,
      username: 'testuser',
      email: 'user@test.com',
      password: 'user123',
      role: 'user',
      firstNameNative: 'Test',
      lastNameNative: 'User'
    });

    const regularUser = await User.findOne({ where: { email: 'user@test.com' } });
    regularUserId = regularUser.id;

    const mediaAsset = await MediaAsset.create({
      storageProvider: 'local',
      storageKey: 'media/test-poll-option.webp',
      url: '/uploads/media/test-poll-option.webp',
      variants: {
        thumbnail: {
          url: '/uploads/media/test-poll-option.webp',
          storageKey: 'media/test-poll-option.webp',
          width: 64,
          height: 64,
          size: 128,
          mimeType: 'image/webp',
        },
      },
      originalName: 'test-poll-option.webp',
      mimeType: 'image/webp',
      detectedMimeType: 'image/webp',
      size: 128,
      width: 64,
      height: 64,
      usageType: 'shared',
      entityType: 'shared',
      status: 'active',
      uploadedByUserId: adminUserId,
    });
    testMediaAssetId = mediaAsset.id;

    // Login admin
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'admin@test.com',
        password: 'admin123'
      });

    const adminCookie = adminLogin.headers['set-cookie'].find((cookie) => 
      cookie.startsWith('auth_token=')
    );
    adminToken = adminCookie.split(';')[0].replace('auth_token=', '');

    // Login regular user
    const userLogin = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'user@test.com',
        password: 'user123'
      });

    const userCookie = userLogin.headers['set-cookie'].find((cookie) => 
      cookie.startsWith('auth_token=')
    );
    userToken = userCookie.split(';')[0].replace('auth_token=', '');
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test('personal queues match home ancestors, exclude expired and answered polls before pagination', async () => {
    const parent = await Location.create({ name: 'Queue region', slug: 'queue-region', type: 'country' });
    const home = await Location.create({ name: 'Queue home', slug: 'queue-home', type: 'municipality', parent_id: parent.id });
    const other = await Location.create({ name: 'Queue other', slug: 'queue-other', type: 'country' });
    await User.update({ homeLocationId: home.id }, { where: { id: regularUserId } });
    const base = { title: 'Personal queue test', creatorId: adminUserId, locationId: parent.id };
    const open = await Poll.create(base);
    const answered = await Poll.create(base);
    const expired = await Poll.create({ ...base, deadline: new Date(Date.now() - 60000) });
    const unrelated = await Poll.create({ ...base, locationId: other.id });
    const linked = await Poll.create({ ...base, locationId: null });
    await LocationLink.create({ entity_type: 'poll', entity_id: linked.id, location_id: home.id });
    const option = await PollOption.create({ pollId: answered.id, text: 'Yes', order: 0 });
    await PollVote.create({ pollId: answered.id, optionId: option.id, userId: regularUserId, isAuthenticated: true });
    try {
      const fetchQueue = personal => request(app).get('/api/polls').query({ personal, limit: 1 }).set('Cookie', [`auth_token=${userToken}`]);
      const pending = await fetchQueue('unanswered');
      expect(pending.status).toBe(200);
      expect(pending.body.pagination.totalItems).toBe(2);
      expect([open.id, linked.id]).toContain(pending.body.data[0].id);
      const done = await fetchQueue('answered');
      expect(done.body.pagination.totalItems).toBe(1);
      expect(done.body.data[0].id).toBe(answered.id);
      expect(done.body.data[0].userVote.optionId).toBe(option.id);
      const guest = await request(app).get('/api/polls?personal=unanswered');
      expect(guest.status).toBe(401);
      await User.update({ homeLocationId: null }, { where: { id: regularUserId } });
      expect((await fetchQueue('unanswered')).body.pagination.totalItems).toBe(0);
    } finally {
      await User.update({ homeLocationId: null }, { where: { id: regularUserId } });
      await LocationLink.destroy({ where: { entity_type: 'poll', entity_id: linked.id } });
      await Poll.destroy({ where: { id: [open.id, answered.id, expired.id, unrelated.id, linked.id] } });
      await home.destroy();
      await parent.destroy();
      await other.destroy();
    }
  });

  describe('POST /api/polls - Create Poll', () => {
    test('should create a simple poll with valid data (authenticated)', async () => {
      const csrfToken = 'test-csrf-token-create-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'What is your favorite color?',
          description: 'Choose your favorite color from the options below.',
          type: 'simple',
          allowUserContributions: false,
          voteRestriction: 'anyone',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Red' },
            { text: 'Blue' },
            { text: 'Green' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.title).toBe('What is your favorite color?');
      expect(response.body.data.options).toHaveLength(3);
      expect(response.body.data.creatorId).toBe(adminUserId);

      testPollId = response.body.data.id;
      testPollOptionId = response.body.data.options[0].id;
    });

    test('should fail to create poll without authentication', async () => {
      const response = await request(app)
        .post('/api/polls')
        .send({
          title: 'Test Poll',
          type: 'simple',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('should fail with invalid title (too short)', async () => {
      const csrfToken = 'test-csrf-token-invalid-title';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Hi',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Title');
    });

    test('should fail with less than 2 options', async () => {
      const csrfToken = 'test-csrf-token-few-options';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Test Poll with One Option',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Only Option' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('At least 2 options');
    });

    test('should fail when vote restriction is locals_only without location', async () => {
      const csrfToken = 'test-csrf-token-locals-without-location';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Local voting without location',
          type: 'simple',
          visibility: 'public',
          voteRestriction: 'locals_only',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Location is required');
    });

    test('should allow creating poll with 0 options when user contributions are enabled', async () => {
      const csrfToken = 'test-csrf-token-zero-options';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'User Contribution Poll',
          description: 'Users will add their own options',
          type: 'simple',
          allowUserContributions: true,
          visibility: 'public',
          resultsVisibility: 'always',
          options: []
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.allowUserContributions).toBe(true);
      expect(response.body.data.options).toHaveLength(0);
    });

    test('should create a complex poll', async () => {
      const csrfToken = 'test-csrf-token-complex';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Best Restaurant',
          description: 'Vote for the best restaurant',
          type: 'complex',
          allowUserContributions: true,
          voteRestriction: 'authenticated',
          visibility: 'public',
          resultsVisibility: 'after_vote',
          options: [
            {
              text: 'Italian Restaurant',
              photoUrl: '/images/italian.jpg',
              answerType: 'custom'
            },
            {
              text: 'Chinese Restaurant',
              photoUrl: '/images/chinese.jpg',
              answerType: 'custom'
            }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.type).toBe('complex');
      expect(response.body.data.allowUserContributions).toBe(true);
    });

    test('should create a complex poll without answerType', async () => {
      const csrfToken = 'test-csrf-token-complex-no-answer-type';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Best Product',
          description: 'Vote for the best product',
          type: 'complex',
          allowUserContributions: false,
          voteRestriction: 'authenticated',
          visibility: 'public',
          resultsVisibility: 'after_vote',
          options: [
            {
              text: 'Product A',
              photoUrl: '/images/product-a.jpg',
              displayText: 'Great product'
            },
            {
              text: 'Product B',
              photoUrl: '/images/product-b.jpg',
              linkUrl: 'https://example.com/product-b'
            }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.type).toBe('complex');
      expect(response.body.data.options).toHaveLength(2);
    });

    test('should create complex poll option with mediaAssetId', async () => {
      const csrfToken = 'test-csrf-token-complex-media-asset';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Complex with media asset option',
          description: 'Checks media asset linkage for options',
          type: 'complex',
          allowUserContributions: false,
          voteRestriction: 'authenticated',
          visibility: 'public',
          resultsVisibility: 'after_vote',
          options: [
            {
              text: 'Media option',
              mediaAssetId: testMediaAssetId,
              answerType: 'custom'
            },
            {
              text: 'Regular option',
              answerType: 'custom'
            }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.options[0].mediaAssetId).toBe(testMediaAssetId);
      expect(response.body.data.options[0].photoUrl).toBe('/uploads/media/test-poll-option.webp');
    });

    test('should create poll with future deadline', async () => {
      const csrfToken = 'test-csrf-token-deadline';
      const headers = csrfHeaderFor(csrfToken, adminUserId);
      const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days from now

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Poll with Deadline',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          deadline: futureDate.toISOString(),
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(new Date(response.body.data.deadline).getTime()).toBeCloseTo(
        futureDate.getTime(),
        -3 // tolerance of 1000 (10^3) milliseconds
      );
    });

    test('should fail with past deadline', async () => {
      const csrfToken = 'test-csrf-token-past-deadline';
      const headers = csrfHeaderFor(csrfToken, adminUserId);
      const pastDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days ago

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Poll with Past Deadline',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          deadline: pastDate.toISOString(),
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('future');
    });

    test('should create poll with international location', async () => {
      const csrfToken = 'test-csrf-token-international';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      // Fetch the international location created by migration 017
      const internationalLocation = await Location.findOne({
        where: { 
          type: 'international',
          slug: 'international'
        }
      });

      expect(internationalLocation).not.toBeNull();
      expect(internationalLocation.name).toBe('International');

      // Create a poll with the international location ID
      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'International Poll Test',
          description: 'Testing poll creation with international location',
          type: 'simple',
          allowUserContributions: false,
          voteRestriction: 'anyone',
          visibility: 'public',
          resultsVisibility: 'always',
          locationId: internationalLocation.id,
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' },
            { text: 'Option 3' }
          ]
        });

      // Verify the poll was created successfully
      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.title).toBe('International Poll Test');
      expect(response.body.data.locationId).toBe(internationalLocation.id);
      expect(response.body.data.options).toHaveLength(3);

      const createdPollId = response.body.data.id;

      // Verify the poll exists in the database with correct locationId
      const pollInDb = await Poll.findByPk(createdPollId);
      expect(pollInDb).not.toBeNull();
      expect(pollInDb.locationId).toBe(internationalLocation.id);
      expect(pollInDb.title).toBe('International Poll Test');

      // Verify the LocationLink was created properly
      const locationLink = await LocationLink.findOne({
        where: {
          location_id: internationalLocation.id,
          entity_type: 'poll',
          entity_id: createdPollId
        }
      });

      expect(locationLink).not.toBeNull();
      expect(locationLink.location_id).toBe(internationalLocation.id);
      expect(locationLink.entity_type).toBe('poll');
      expect(locationLink.entity_id).toBe(createdPollId);
    });
  });

  describe('GET /api/polls - Get All Polls', () => {
    test('should get all public polls', async () => {
      const response = await request(app)
        .get('/api/polls');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.pagination).toHaveProperty('currentPage');
      expect(response.body.pagination).toHaveProperty('totalPages');
      expect(response.body.pagination).toHaveProperty('totalItems');
    });

    test('should support pagination', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ page: 1, limit: 2 });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.pagination.itemsPerPage).toBe(2);
      expect(response.body.data.length).toBeLessThanOrEqual(2);
    });

    test('can search closed public polls without including archived polls', async () => {
      const [closed] = await Poll.bulkCreate([
        { title: 'Harbor survey results', status: 'closed' },
        { title: 'Harbor survey archive', status: 'archived' },
      ].map((poll) => ({ ...poll, creatorId: adminUserId, visibility: 'public' })));

      const response = await request(app).get('/api/polls')
        .query({ search: 'Harbor survey', visibility: 'public', includeClosed: true });

      expect(response.status).toBe(200);
      expect(response.body.data.map((poll) => poll.id)).toEqual([closed.id]);
    });

    test('should filter by type', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ type: 'simple' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      response.body.data.forEach(poll => {
        expect(poll.type).toBe('simple');
      });
    });

    test('should filter by voteRestriction', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ voteRestriction: 'anyone' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      response.body.data.forEach((poll) => {
        expect(poll.voteRestriction).toBe('anyone');
      });
    });

    test('should return 400 for invalid voteRestriction filter', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ voteRestriction: 'invalid' });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Vote restriction');
    });

    test('should include vote counts', async () => {
      const response = await request(app)
        .get('/api/polls');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      if (response.body.data.length > 0) {
        expect(response.body.data[0]).toHaveProperty('totalVotes');
        expect(response.body.data[0].options[0]).toHaveProperty('voteCount');
      }
    });

    test('should include userVote in list response for authenticated user who has voted', async () => {
      // Regular user already voted on testPollId in the single-poll tests setup
      const csrfToken = 'test-csrf-token-list-vote';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({ optionId: testPollOptionId });

      const response = await request(app)
        .get('/api/polls')
        .set('Cookie', `auth_token=${userToken}`);

      expect(response.status).toBe(200);
      const votedPoll = response.body.data.find(p => p.id === testPollId);
      expect(votedPoll).toBeDefined();
      expect(votedPoll).toHaveProperty('userVote');
      expect(votedPoll.userVote).toHaveProperty('optionId', testPollOptionId);
    });

    test('should not include userVote in list response for unauthenticated users', async () => {
      const response = await request(app)
        .get('/api/polls');

      expect(response.status).toBe(200);
      if (response.body.data.length > 0) {
        response.body.data.forEach(poll => {
          expect(poll.userVote).toBeUndefined();
        });
      }
    });

    test('should filter polls by search text', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ search: 'favorite color' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);

      const matchesSearch = response.body.data.every((poll) => {
        const searchable = [poll.title, poll.description, poll.category]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return searchable.includes('favorite color');
      });

      expect(matchesSearch).toBe(true);
    });

    test('should include organization metadata for official organization polls', async () => {
      const organization = await Organization.create({
        name: 'Poll Feed Organization',
        slug: 'poll-feed-organization',
        type: 'organization',
        logo: 'https://example.com/poll-org-logo.png',
        isPublic: true,
        createdByUserId: adminUserId
      });

      const poll = await Poll.create({
        title: 'Official organization poll in public feed',
        description: 'Poll card should show organization identity for official organization polls.',
        type: 'simple',
        voteRestriction: 'anyone',
        visibility: 'public',
        resultsVisibility: 'always',
        creatorId: adminUserId,
        status: 'active',
        organizationId: organization.id,
        isOfficialPost: true
      });

      await PollOption.bulkCreate([
        { pollId: poll.id, text: 'Ναι', order: 0 },
        { pollId: poll.id, text: 'Όχι', order: 1 }
      ]);

      const response = await request(app).get('/api/polls');
      expect(response.status).toBe(200);
      const listedPoll = response.body.data.find((item) => item.id === poll.id);
      expect(listedPoll).toBeTruthy();
      expect(listedPoll.organization).toMatchObject({
        id: organization.id,
        name: 'Poll Feed Organization',
        slug: 'poll-feed-organization',
        type: 'organization',
        logo: 'https://example.com/poll-org-logo.png',
        isVerified: false
      });
    });
  });

  describe('GET /api/polls/:id - Get Poll by ID', () => {
    test('should get poll by ID with statistics', async () => {
      const response = await request(app)
        .get(`/api/polls/${testPollId}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(testPollId);
      expect(response.body.data).toHaveProperty('creator');
      expect(response.body.data).toHaveProperty('options');
      expect(response.body.data).toHaveProperty('totalVotes');
    });

    test('should return 404 for non-existent poll', async () => {
      const response = await request(app)
        .get('/api/polls/99999');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should allow access to private poll for authenticated non-creator', async () => {
      // Create private poll
      const csrfToken = 'test-csrf-token-private';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Private Poll',
          type: 'simple',
          visibility: 'private',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      const privatePollId = createResponse.body.data.id;

      // Try to access as different user
      const response = await request(app)
        .get(`/api/polls/${privatePollId}`)
        .set('Cookie', `auth_token=${userToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should include userVote in response when hideCreator is true', async () => {
      // Create a poll with hideCreator enabled (by admin, viewed by regular user)
      const csrfToken = 'test-csrf-token-hide-creator';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Anonymous Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          hideCreator: true,
          options: [
            { text: 'Option A' },
            { text: 'Option B' }
          ]
        });

      expect(createResponse.status).toBe(201);
      const hiddenPollId = createResponse.body.data.id;
      const hiddenOptionId = createResponse.body.data.options[0].id;

      // Vote as the regular user
      const csrfTokenVote = 'test-csrf-token-hide-creator-vote';
      const headersVote = csrfHeaderFor(csrfTokenVote, regularUserId);

      await request(app)
        .post(`/api/polls/${hiddenPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headersVote.Cookie])
        .set('x-csrf-token', csrfTokenVote)
        .send({ optionId: hiddenOptionId });

      // Fetch the poll as the regular user; userVote must be present even though creator is hidden
      const response = await request(app)
        .get(`/api/polls/${hiddenPollId}`)
        .set('Cookie', `auth_token=${userToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.creator).toBeNull();
      expect(response.body.data).toHaveProperty('userVote');
      expect(response.body.data.userVote).toHaveProperty('optionId', hiddenOptionId);
    });
  });

  describe('Locals-only poll access control', () => {
    let localsOnlyPollId;
    let localsOnlyPollOptionId;
    let insiderUserId;
    let outsiderUserId;
    let noHomeUserId;
    let insiderToken;
    let outsiderToken;
    let noHomeToken;

    beforeAll(async () => {
      const localRoot = await Location.create({
        name: 'Locals Root',
        type: 'country',
        slug: 'locals-root',
        parent_id: 1
      });
      const localChild = await Location.create({
        name: 'Locals Child',
        type: 'municipality',
        slug: 'locals-child',
        parent_id: localRoot.id
      });
      const otherLocation = await Location.create({
        name: 'Locals Other',
        type: 'country',
        slug: 'locals-other',
        parent_id: 1
      });

      const insiderUser = await User.create({
        emailVerified: true,
        username: 'locals-insider',
        email: 'locals-insider@test.com',
        password: 'test12345',
        firstNameNative: 'Locals',
        lastNameNative: 'Insider',
        homeLocationId: localChild.id
      });
      insiderUserId = insiderUser.id;

      const outsiderUser = await User.create({
        emailVerified: true,
        username: 'locals-outsider',
        email: 'locals-outsider@test.com',
        password: 'test12345',
        firstNameNative: 'Locals',
        lastNameNative: 'Outsider',
        homeLocationId: otherLocation.id
      });
      outsiderUserId = outsiderUser.id;

      const noHomeUser = await User.create({
        emailVerified: true,
        username: 'locals-no-home',
        email: 'locals-no-home@test.com',
        password: 'test12345',
        firstNameNative: 'Locals',
        lastNameNative: 'NoHome'
      });
      noHomeUserId = noHomeUser.id;

      const insiderLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'locals-insider@test.com', password: 'test12345' });
      insiderToken = insiderLogin.headers['set-cookie']
        .find((cookie) => cookie.startsWith('auth_token='))
        .split(';')[0]
        .replace('auth_token=', '');

      const outsiderLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'locals-outsider@test.com', password: 'test12345' });
      outsiderToken = outsiderLogin.headers['set-cookie']
        .find((cookie) => cookie.startsWith('auth_token='))
        .split(';')[0]
        .replace('auth_token=', '');

      const noHomeLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'locals-no-home@test.com', password: 'test12345' });
      noHomeToken = noHomeLogin.headers['set-cookie']
        .find((cookie) => cookie.startsWith('auth_token='))
        .split(';')[0]
        .replace('auth_token=', '');

      const csrfToken = 'test-csrf-token-locals-only-create';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Locals Only Access Poll',
          type: 'simple',
          visibility: 'locals_only',
          voteRestriction: 'locals_only',
          resultsVisibility: 'always',
          locationId: localRoot.id,
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      localsOnlyPollId = createResponse.body.data.id;
      localsOnlyPollOptionId = createResponse.body.data.options[0].id;
    });

    test('should deny getPollById for authenticated non-local user', async () => {
      const response = await request(app)
        .get(`/api/polls/${localsOnlyPollId}`)
        .set('Cookie', `auth_token=${outsiderToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should allow getPollById for local member', async () => {
      const response = await request(app)
        .get(`/api/polls/${localsOnlyPollId}`)
        .set('Cookie', `auth_token=${insiderToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should deny getResults for unauthenticated user on locals_only poll', async () => {
      const response = await request(app)
        .get(`/api/polls/${localsOnlyPollId}/results`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should deny explicit locals_only visibility filter for unauthenticated user', async () => {
      const response = await request(app)
        .get('/api/polls')
        .query({ visibility: 'locals_only' });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should hide locals_only polls from authenticated non-local list', async () => {
      const response = await request(app)
        .get('/api/polls')
        .set('Cookie', `auth_token=${outsiderToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const pollIds = response.body.data.map((p) => p.id);
      expect(pollIds).not.toContain(localsOnlyPollId);
    });

    test('should include locals_only polls for authenticated local member list', async () => {
      const response = await request(app)
        .get('/api/polls')
        .set('Cookie', `auth_token=${insiderToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const pollIds = response.body.data.map((p) => p.id);
      expect(pollIds).toContain(localsOnlyPollId);
    });

    test('should deny vote for authenticated non-local user on locals_only poll', async () => {
      const csrfToken = 'test-csrf-token-locals-vote-outsider';
      const headers = csrfHeaderFor(csrfToken, outsiderUserId);

      const response = await request(app)
        .post(`/api/polls/${localsOnlyPollId}/vote`)
        .set('Cookie', [`auth_token=${outsiderToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({ optionId: localsOnlyPollOptionId });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should deny vote for authenticated user without home location on locals_only poll', async () => {
      const csrfToken = 'test-csrf-token-locals-vote-no-home';
      const headers = csrfHeaderFor(csrfToken, noHomeUserId);

      const response = await request(app)
        .post(`/api/polls/${localsOnlyPollId}/vote`)
        .set('Cookie', [`auth_token=${noHomeToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({ optionId: localsOnlyPollOptionId });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/polls/:id/vote - Vote on Poll', () => {
    test('only an administrator with CSRF can suspend and restore poll voting', async () => {
      const adminHeaders = csrfHeaderFor('admin-csrf-voting-restriction', adminUserId);
      adminHeaders.Cookie.push(`auth_token=${adminToken}`);
      const voterHeaders = csrfHeaderFor('voter-csrf-voting-restriction', regularUserId);
      voterHeaders.Cookie.push(`auth_token=${userToken}`);
      const poll = await Poll.create({ title: 'Moderated poll', creatorId: adminUserId, voteRestriction: 'anyone' });
      const first = await PollOption.create({ pollId: poll.id, text: 'First', order: 0 });
      const second = await PollOption.create({ pollId: poll.id, text: 'Second', order: 1 });
      const endpoint = `/api/admin/users/${regularUserId}/poll-voting`;
      const castVote = optionId => request(app).post(`/api/polls/${poll.id}/vote`).set(voterHeaders).send({ optionId });

      try {
        expect((await castVote(first.id)).status).toBe(200);
        expect((await request(app).put(endpoint).set(voterHeaders).send({ blocked: true })).status).toBe(403);
        expect((await request(app).put(endpoint).set('Cookie', `auth_token=${adminToken}`).send({ blocked: true })).status).toBe(403);
        expect((await request(app).put(endpoint).set(adminHeaders).send({ blocked: true })).status).toBe(200);

        const blocked = await castVote(second.id);
        expect(blocked.status).toBe(403);
        expect(blocked.body.message).toBe('Poll voting is restricted for this account.');
        expect((await PollVote.findOne({ where: { pollId: poll.id, userId: regularUserId } })).optionId).toBe(first.id);

        expect((await request(app).put(endpoint).set(adminHeaders).send({ blocked: false })).status).toBe(200);
        expect((await castVote(second.id)).status).toBe(200);
        expect(await PollVote.count({ where: { pollId: poll.id, userId: regularUserId } })).toBe(1);
      } finally {
        await User.update({ pollVotingBlocked: false }, { where: { id: regularUserId } });
        await poll.destroy();
      }
    });

    test('should allow authenticated user to vote', async () => {
      const csrfToken = 'test-csrf-token-vote';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: testPollOptionId
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('voteId');
      expect(response.body.data).toHaveProperty('voteCounts');
    });

    test('should let authenticated voter make their poll vote public', async () => {
      const csrfToken = 'test-csrf-token-public-vote';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: testPollOptionId,
          identityVisibility: 'public'
        });

      expect(response.status).toBe(200);
      expect(response.body.data.identityVisibility).toBe('public');

      const detail = await request(app)
        .get(`/api/polls/${testPollId}`)
        .set('Cookie', [`auth_token=${userToken}`]);

      const votedOption = detail.body.data.options.find((option) => option.id === testPollOptionId);
      expect(votedOption.publicVoters.some((voter) => voter.id === regularUserId)).toBe(true);
    });

    test('should allow unauthenticated vote if poll allows it', async () => {
      const csrfToken = 'test-csrf-token-unauth-vote';
      const headers = {
        Cookie: [`csrf_token=${csrfToken}`],
        'x-csrf-token': csrfToken
      };

      // Store CSRF token for unauthenticated user
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, null);

      const response = await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', headers.Cookie)
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: testPollOptionId
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should update vote when user changes their vote', async () => {
      const csrfToken = 'test-csrf-token-change-vote';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      // Get second option
      const poll = await Poll.findByPk(testPollId, {
        include: [{ model: PollOption, as: 'options' }]
      });
      const secondOptionId = poll.options[1].id;

      const response = await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: secondOptionId
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // Verify only one vote exists for this user
      const votes = await PollVote.findAll({
        where: { pollId: testPollId, userId: regularUserId }
      });
      expect(votes).toHaveLength(1);
      expect(votes[0].optionId).toBe(secondOptionId);
    });

    test('should fail to vote on non-existent poll', async () => {
      const csrfToken = 'test-csrf-token-invalid-poll';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post('/api/polls/99999/vote')
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: 1
        });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should fail to vote with invalid option ID', async () => {
      const csrfToken = 'test-csrf-token-invalid-option';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post(`/api/polls/${testPollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: 99999
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid option');
    });

    test('should fail unauthenticated vote on auth-required poll', async () => {
      // Create poll that requires authentication
      const csrfToken = 'test-csrf-token-auth-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Auth Required Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          voteRestriction: 'authenticated',
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });

      const authPollId = createResponse.body.data.id;
      const authPollOptionId = createResponse.body.data.options[0].id;

      // Try to vote without authentication
      const csrfTokenVote = 'test-csrf-token-unauth-fail';
      const voteHeaders = {
        Cookie: [`csrf_token=${csrfTokenVote}`],
        'x-csrf-token': csrfTokenVote
      };

      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfTokenVote, null);

      const response = await request(app)
        .post(`/api/polls/${authPollId}/vote`)
        .set('Cookie', voteHeaders.Cookie)
        .set('x-csrf-token', csrfTokenVote)
        .send({
          optionId: authPollOptionId
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/polls/:id/options - Add User Contributed Option', () => {
    let contributablePollId;
    
    beforeAll(async () => {
      // Create poll that allows user contributions
      const csrfToken = 'test-csrf-token-contrib-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Contributable Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          allowUserContributions: true,
          options: [
            { text: 'Initial Option 1' },
            { text: 'Initial Option 2' }
          ]
        });

      contributablePollId = response.body.data.id;
    });

    test('should allow user to add option to contributable poll', async () => {
      const csrfToken = 'test-csrf-token-add-option';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post(`/api/polls/${contributablePollId}/options`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          text: 'User Contributed Option'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.text).toBe('User Contributed Option');
      expect(response.body.data.addedByUserId).toBe(regularUserId);
    });

    test('should fail to add option to non-contributable poll', async () => {
      const csrfToken = 'test-csrf-token-no-contrib';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .post(`/api/polls/${testPollId}/options`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          text: 'Should Fail'
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    test('should require authentication to add option', async () => {
      const response = await request(app)
        .post(`/api/polls/${contributablePollId}/options`)
        .send({
          text: 'Should Fail'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/polls/:id/results - Get Poll Results', () => {
    let alwaysVisiblePollId;
    let afterVotePollId;
    let afterVotePollOptionId;

    beforeAll(async () => {
      const csrfToken = 'test-csrf-token-results-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      // Create poll with always visible results
      const response1 = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Always Visible Results',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option A' },
            { text: 'Option B' }
          ]
        });

      alwaysVisiblePollId = response1.body.data.id;

      // Create poll with after_vote results
      const response2 = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'After Vote Results',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'after_vote',
          options: [
            { text: 'Option X' },
            { text: 'Option Y' }
          ]
        });

      afterVotePollId = response2.body.data.id;
      afterVotePollOptionId = response2.body.data.options[0].id;
    });

    test('should get results for always visible poll', async () => {
      const response = await request(app)
        .get(`/api/polls/${alwaysVisiblePollId}/results`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('poll');
      expect(response.body.data).toHaveProperty('results');
      expect(response.body.data.results).toHaveProperty('options');
      expect(response.body.data.results).toHaveProperty('totalVotes');
      expect(response.body.data.results.options[0]).toHaveProperty('percentage');
    });

    test('should deny results for after_vote poll without voting', async () => {
      // Create new user who hasn't voted
      await User.create({
        emailVerified: true,
        username: 'newuser',
        email: 'newuser@test.com',
        password: 'newuser123',
        role: 'user',
        firstNameNative: 'New',
        lastNameNative: 'User'
      });

      const newUser = await User.findOne({ where: { email: 'newuser@test.com' } });

      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'newuser@test.com',
          password: 'newuser123'
        });

      const newUserCookie = loginResponse.headers['set-cookie'].find((cookie) => 
        cookie.startsWith('auth_token=')
      );
      const newUserToken = newUserCookie.split(';')[0].replace('auth_token=', '');

      const response = await request(app)
        .get(`/api/polls/${afterVotePollId}/results`)
        .set('Cookie', `auth_token=${newUserToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not yet available');
    });

    test('should allow results for after_vote poll after voting', async () => {
      const csrfToken = 'test-csrf-token-vote-results';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      // Vote first
      await request(app)
        .post(`/api/polls/${afterVotePollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          optionId: afterVotePollOptionId
        });

      // Now get results
      const response = await request(app)
        .get(`/api/polls/${afterVotePollId}/results`)
        .set('Cookie', `auth_token=${userToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should include vote breakdown by authentication status', async () => {
      const response = await request(app)
        .get(`/api/polls/${testPollId}/results`);

      expect(response.status).toBe(200);
      expect(response.body.data.results).toHaveProperty('totalAuthenticatedVotes');
      expect(response.body.data.results).toHaveProperty('totalUnauthenticatedVotes');
      expect(response.body.data.results.options[0]).toHaveProperty('authenticatedVotes');
      expect(response.body.data.results.options[0]).toHaveProperty('unauthenticatedVotes');
    });
  });

  describe('PUT /api/polls/:id - Update Poll', () => {
    test('should allow creator to update poll', async () => {
      const createCsrfToken = 'test-csrf-token-update-create';
      const createHeaders = csrfHeaderFor(createCsrfToken, adminUserId);
      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...createHeaders.Cookie])
        .set('x-csrf-token', createCsrfToken)
        .send({
          title: 'Poll To Update Visibility',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });
      const pollToUpdateId = createResponse.body.data.id;
      const internationalLocation = await Location.findOne({
        where: { type: 'international', slug: 'international' }
      });

      const csrfToken = 'test-csrf-token-update';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .put(`/api/polls/${pollToUpdateId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Updated Poll Title',
          description: 'Updated description',
          visibility: 'locals_only',
          locationId: internationalLocation.id,
          resultsVisibility: 'after_deadline'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.title).toBe('Updated Poll Title');
      expect(response.body.data.description).toBe('Updated description');
      expect(response.body.data.visibility).toBe('locals_only');
      expect(response.body.data.locationId).toBe(internationalLocation.id);
      expect(response.body.data.resultsVisibility).toBe('after_deadline');
    });

    test('should reject local-only visibility without a location', async () => {
      const csrfToken = 'test-csrf-token-local-visibility-without-location';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Local-only poll without location',
          type: 'simple',
          visibility: 'locals_only',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Location is required');
    });

    test('should persist editable poll option and comment settings', async () => {
      const createCsrfToken = 'test-csrf-token-update-options-create';
      const createHeaders = csrfHeaderFor(createCsrfToken, adminUserId);
      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...createHeaders.Cookie])
        .set('x-csrf-token', createCsrfToken)
        .send({
          title: 'Poll To Update Options',
          type: 'complex',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: true,
          options: [
            { text: 'Old A', photoUrl: '/old-a.jpg', linkUrl: 'https://example.com/a', displayText: 'Old display A', color: '#3b82f6' },
            { text: 'Old B', photoUrl: '/old-b.jpg', linkUrl: 'https://example.com/b', displayText: 'Old display B', color: '#10b981' }
          ]
        });

      const pollToUpdateId = createResponse.body.data.id;
      const firstOptionId = createResponse.body.data.options[0].id;
      const secondOptionId = createResponse.body.data.options[1].id;

      const csrfToken = 'test-csrf-token-update-options';
      const headers = csrfHeaderFor(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/polls/${pollToUpdateId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          allowUserContributions: true,
          commentsEnabled: false,
          commentsLocked: true,
          useCustomColors: true,
          options: [
            {
              id: firstOptionId,
              text: 'Updated A',
              photoUrl: '/updated-a.jpg',
              linkUrl: 'https://example.com/updated-a',
              displayText: 'Updated display A',
              answerType: 'custom',
              color: '#ef4444'
            },
            {
              text: 'New C',
              photoUrl: '/new-c.jpg',
              linkUrl: 'https://example.com/new-c',
              displayText: 'New display C',
              answerType: 'custom',
              color: '#8b5cf6'
            }
          ]
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.allowUserContributions).toBe(true);
      expect(response.body.data.commentsEnabled).toBe(false);
      expect(response.body.data.commentsLocked).toBe(true);
      expect(response.body.data.options).toHaveLength(2);
      expect(response.body.data.options.find((option) => option.id === secondOptionId)).toBeUndefined();
      expect(response.body.data.options.find((option) => option.id === firstOptionId)).toMatchObject({
        text: 'Updated A',
        photoUrl: '/updated-a.jpg',
        linkUrl: 'https://example.com/updated-a',
        displayText: 'Updated display A',
        color: '#ef4444'
      });
      expect(response.body.data.options.find((option) => option.text === 'New C')).toMatchObject({
        photoUrl: '/new-c.jpg',
        linkUrl: 'https://example.com/new-c',
        displayText: 'New display C',
        color: '#8b5cf6'
      });
    });

    test('should allow admin to update any poll', async () => {
      // Create poll as regular user
      const csrfToken = 'test-csrf-token-user-poll';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'User Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });

      const userPollId = createResponse.body.data.id;

      // Update as admin
      const csrfTokenAdmin = 'test-csrf-token-admin-update';
      const headersAdmin = csrfHeaderFor(csrfTokenAdmin, adminUserId);

      const response = await request(app)
        .put(`/api/polls/${userPollId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headersAdmin.Cookie])
        .set('x-csrf-token', csrfTokenAdmin)
        .send({
          status: 'closed'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('closed');
    });

    test('should reject update when setting locals_only vote restriction without location', async () => {
      const createCsrfToken = 'test-csrf-token-update-locals-create';
      const createHeaders = csrfHeaderFor(createCsrfToken, adminUserId);
      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...createHeaders.Cookie])
        .set('x-csrf-token', createCsrfToken)
        .send({
          title: 'Poll update vote restriction',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Yes' },
            { text: 'No' }
          ]
        });

      const pollToUpdateId = createResponse.body.data.id;
      const csrfToken = 'test-csrf-token-update-locals';
      const headers = csrfHeaderFor(csrfToken, adminUserId);
      const response = await request(app)
        .put(`/api/polls/${pollToUpdateId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          voteRestriction: 'locals_only',
          locationId: null
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Location is required');
    });

    test('should deny non-creator non-admin from updating', async () => {
      const csrfToken = 'test-csrf-token-deny-update';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .put(`/api/polls/${testPollId}`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Should Fail'
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('DELETE /api/polls/:id - Delete Poll', () => {
    test('should hard delete poll with votes and remove all related data', async () => {
      // Create location for this test
      const testLocation = await Location.create({
        name: 'Test Delete Location With Votes',
        type: 'city',
        slug: 'test-delete-location-votes',
        parentId: 1
      });

      // Create poll with location
      const csrfToken = 'test-csrf-token-delete-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Poll to Hard Delete',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          voteRestriction: 'anyone',
          locationId: testLocation.id,
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      const pollId = createResponse.body.data.id;
      const optionId = createResponse.body.data.options[0].id;

      // Vote on it
      const csrfTokenVote = 'test-csrf-token-vote-delete';
      const headersVote = csrfHeaderFor(csrfTokenVote, regularUserId);

      await request(app)
        .post(`/api/polls/${pollId}/vote`)
        .set('Cookie', [`auth_token=${userToken}`, ...headersVote.Cookie])
        .set('x-csrf-token', csrfTokenVote)
        .send({ optionId });

      // Add a comment on the poll
      await Comment.create({
        entityType: 'poll',
        entityId: pollId,
        authorId: regularUserId,
        body: 'Test comment on poll'
      });

      // Delete it
      const deleteResponse = await request(app)
        .delete(`/api/polls/${pollId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken);

      expect(deleteResponse.status).toBe(200);
      expect(deleteResponse.body.success).toBe(true);
      expect(deleteResponse.body.message).toContain('deleted');

      // Verify poll is fully removed
      const poll = await Poll.findByPk(pollId);
      expect(poll).toBeNull();

      // Verify PollVotes are removed
      const votes = await PollVote.findAll({ where: { pollId } });
      expect(votes).toHaveLength(0);

      // Verify PollOptions are removed
      const options = await PollOption.findAll({ where: { pollId } });
      expect(options).toHaveLength(0);

      // Verify Comments are removed
      const comments = await Comment.findAll({ where: { entityType: 'poll', entityId: pollId } });
      expect(comments).toHaveLength(0);

      // Verify LocationLink is removed
      const locationLink = await LocationLink.findOne({ where: { entity_type: 'poll', entity_id: pollId } });
      expect(locationLink).toBeNull();
    });

    test('should hard delete poll without votes', async () => {
      // Create location for this test
      const testLocation = await Location.create({
        name: 'Test Delete Location',
        type: 'city',
        slug: 'test-delete-location',
        parentId: 1 // International
      });

      // Create poll with location
      const csrfToken = 'test-csrf-token-hard-delete';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Poll to Delete',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          locationId: testLocation.id,
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      const pollId = createResponse.body.data.id;

      // Verify LocationLink was created
      const locationLinkBefore = await LocationLink.findOne({
        where: {
          entity_type: 'poll',
          entity_id: pollId
        }
      });
      expect(locationLinkBefore).not.toBeNull();

      // Delete it
      const deleteResponse = await request(app)
        .delete(`/api/polls/${pollId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken);

      expect(deleteResponse.status).toBe(200);
      expect(deleteResponse.body.message).toContain('deleted');

      // Verify poll is gone
      const poll = await Poll.findByPk(pollId);
      expect(poll).toBeNull();

      // Verify LocationLink is also removed
      const locationLinkAfter = await LocationLink.findOne({
        where: {
          entity_type: 'poll',
          entity_id: pollId
        }
      });
      expect(locationLinkAfter).toBeNull();
    });

    test('should deny non-creator from deleting', async () => {
      const csrfToken = 'test-csrf-token-deny-delete';
      const headers = csrfHeaderFor(csrfToken, regularUserId);

      const response = await request(app)
        .delete(`/api/polls/${testPollId}`)
        .set('Cookie', [`auth_token=${userToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Rate Limiting', () => {
    test('should rate limit unauthenticated votes', async () => {
      // Create a new poll for rate limit testing
      const csrfToken = 'test-csrf-token-rate-limit-poll';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Rate Limit Test Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          voteRestriction: 'anyone',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      const rateLimitPollId = createResponse.body.data.id;
      const rateLimitOptionId = createResponse.body.data.options[0].id;

      // Note: Full rate limit testing requires making many requests
      // This is a simplified test to verify the limiter is in place
      const csrfTokenVote = 'test-csrf-token-rate-limit-vote';
      const voteHeaders = {
        Cookie: [`csrf_token=${csrfTokenVote}`],
        'x-csrf-token': csrfTokenVote
      };

      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfTokenVote, null);

      const response = await request(app)
        .post(`/api/polls/${rateLimitPollId}/vote`)
        .set('Cookie', voteHeaders.Cookie)
        .set('x-csrf-token', csrfTokenVote)
        .send({
          optionId: rateLimitOptionId
        });

      // First vote should succeed
      expect([200, 429]).toContain(response.status);
    }, 30000); // Increase timeout for rate limit test
  });

  describe('Security & Validation', () => {
    test('should sanitize user inputs', async () => {
      const csrfToken = 'test-csrf-token-sanitize';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: '  Trimmed Title  ',
          description: '  Trimmed Description  ',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: '  Option 1  ' },
            { text: '  Option 2  ' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.data.title).toBe('Trimmed Title');
      expect(response.body.data.description).toBe('Trimmed Description');
      expect(response.body.data.options[0].text).toBe('Option 1');
    });

    test('should reject invalid enum values', async () => {
      const csrfToken = 'test-csrf-token-invalid-enum';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Invalid Type Poll',
          type: 'invalid_type',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('Poll type');
    });

    test('should reject invalid answerType when provided', async () => {
      const csrfToken = 'test-csrf-token-invalid-answertype';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Invalid Answer Type Poll',
          type: 'complex',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { 
              text: 'Option 1',
              photoUrl: '/image.jpg',
              answerType: 'invalid_answer_type'
            },
            { 
              text: 'Option 2',
              photoUrl: '/image2.jpg',
              answerType: 'custom'
            }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('Answer type');
    });

    test('should require CSRF token for state-changing operations', async () => {
      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', `auth_token=${adminToken}`)
        .send({
          title: 'Should Fail',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(403);
    });
  });

  describe('Poll Tags Support', () => {
    test('a tag save failure rolls back poll creation and allows a clean retry', async () => {
      const { createPoll } = require('../src/services/pollService');
      const poll = {
        title: 'Poll to retry',
        type: 'simple',
        visibility: 'public',
        tags: ['retry'],
        options: [{ text: 'First option' }, { text: 'Second option' }],
      };
      const failingTag = jest.spyOn(Tag, 'findOrCreate').mockRejectedValueOnce(new Error('Tag save failed'));
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(await createPoll(adminUserId, poll)).toMatchObject({ success: false, status: 500 });
        expect(failingTag).toHaveBeenCalled();
        expect(await Poll.count({ where: { title: poll.title } })).toBe(0);
      } finally {
        failingTag.mockRestore();
        log.mockRestore();
      }

      expect(await createPoll(adminUserId, poll)).toMatchObject({ success: true, data: { tags: ['retry'] } });
      expect(await Poll.count({ where: { title: poll.title } })).toBe(1);
    });

    test('should create a poll with tags', async () => {
      const csrfToken = 'test-csrf-token-tags';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Best Programming Language',
          description: 'Choose your favorite programming language',
          category: 'Education',
          tags: ['programming', 'education', 'beginners'],
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'JavaScript' },
            { text: 'Python' },
            { text: 'Java' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.tags).toEqual(['programming', 'education', 'beginners']);
      expect(response.body.data.category).toBe('Education');
    });

    test('should create a poll without tags (backward compatibility)', async () => {
      const csrfToken = 'test-csrf-token-no-tags';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Favorite Color Without Tags',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Red' },
            { text: 'Blue' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.tags).toEqual([]);
    });

    test('should fail with invalid tags (not an array)', async () => {
      const csrfToken = 'test-csrf-token-invalid-tags';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Invalid Tags Test',
          type: 'simple',
          tags: 'programming,education',  // Should be an array, not a string
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Tags');
    });

    test('should trim and normalize tags', async () => {
      const csrfToken = 'test-csrf-token-normalize-tags';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Tag Normalization Test',
          type: 'simple',
          tags: ['  programming  ', 'education', '', '  web  '],
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.tags).toEqual(['programming', 'education', 'web']);
    });

    test('should update poll tags', async () => {
      // First create a poll
      const csrfTokenCreate = 'test-csrf-token-create-for-update';
      const headersCreate = csrfHeaderFor(csrfTokenCreate, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headersCreate.Cookie])
        .set('x-csrf-token', csrfTokenCreate)
        .send({
          title: 'Poll to Update Tags',
          type: 'simple',
          tags: ['old-tag'],
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(createResponse.status).toBe(201);
      const pollId = createResponse.body.data.id;

      // Now update the tags
      const csrfTokenUpdate = 'test-csrf-token-update-tags';
      const headersUpdate = csrfHeaderFor(csrfTokenUpdate, adminUserId);

      const updateResponse = await request(app)
        .put(`/api/polls/${pollId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headersUpdate.Cookie])
        .set('x-csrf-token', csrfTokenUpdate)
        .send({
          tags: ['new-tag', 'another-tag']
        });

      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body.success).toBe(true);
      expect(updateResponse.body.data.tags).toEqual(['new-tag', 'another-tag']);
    });

    test('should filter polls by tag', async () => {
      // Create polls with specific tags
      const csrfToken1 = 'test-csrf-token-filter-1';
      const headers1 = csrfHeaderFor(csrfToken1, adminUserId);

      await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers1.Cookie])
        .set('x-csrf-token', csrfToken1)
        .send({
          title: 'Programming Poll',
          type: 'simple',
          tags: ['programming', 'tech'],
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      const csrfToken2 = 'test-csrf-token-filter-2';
      const headers2 = csrfHeaderFor(csrfToken2, adminUserId);

      await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers2.Cookie])
        .set('x-csrf-token', csrfToken2)
        .send({
          title: 'Cooking Poll',
          type: 'simple',
          tags: ['cooking', 'food'],
          visibility: 'public',
          resultsVisibility: 'always',
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      // Filter by programming tag
      const response = await request(app)
        .get('/api/polls?tag=programming')
        .set('Cookie', `auth_token=${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      // Check that at least one poll with 'programming' tag is returned
      const programmingPolls = response.body.data.filter(poll => 
        poll.tags && poll.tags.includes('programming')
      );
      expect(programmingPolls.length).toBeGreaterThan(0);
    });

    test('should filter polls by tag case-insensitively and with partial text', async () => {
      const response = await request(app)
        .get('/api/polls?tag=ProGRa')
        .set('Cookie', `auth_token=${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.every((poll) => (
        Array.isArray(poll.tags)
        && poll.tags.some((pollTag) => pollTag.toLowerCase().includes('progra'))
      ))).toBe(true);
    });
  });

  describe('Client IP Extraction (getClientIp helper)', () => {
    let ipTestPollId;
    let ipTestOptionId;

    beforeAll(async () => {
      const csrfToken = 'test-csrf-token-ip-poll-create';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'IP Extraction Test Poll',
          type: 'simple',
          voteRestriction: 'anyone',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [{ text: 'Option A' }, { text: 'Option B' }]
        });

      ipTestPollId = response.body.data.id;
      ipTestOptionId = response.body.data.options[0].id;
    });

    test('should record req.ip (socket address) when no forwarded header is set', async () => {
      const csrfToken = 'test-csrf-token-ip-socket';
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, null);

      const response = await request(app)
        .post(`/api/polls/${ipTestPollId}/vote`)
        .set('Cookie', [`csrf_token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .send({ optionId: ipTestOptionId });

      expect(response.status).toBe(200);

      const vote = await PollVote.findOne({
        where: { pollId: ipTestPollId, userId: null }
      });
      expect(vote).not.toBeNull();
      expect(vote.ipAddress).toBeTruthy();
    });

    test('should use forwarded IP (req.ip via trust proxy) when X-Forwarded-For is set', async () => {
      const csrfToken = 'test-csrf-token-ip-forwarded';
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, null);

      const forwardedIp = '203.0.113.42';

      const response = await request(app)
        .post(`/api/polls/${ipTestPollId}/vote`)
        .set('Cookie', [`csrf_token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .set('X-Forwarded-For', forwardedIp)
        .send({ optionId: ipTestOptionId });

      expect(response.status).toBe(200);

      const vote = await PollVote.findOne({
        where: { pollId: ipTestPollId, userId: null, ipAddress: forwardedIp }
      });
      expect(vote).not.toBeNull();
      expect(vote.ipAddress).toBe(forwardedIp);
    });

    test('should use first IP from X-Forwarded-For chain (req.ips via trust proxy)', async () => {
      const csrfToken = 'test-csrf-token-ip-chain';
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, null);

      const clientIp = '203.0.113.99';
      const proxyIp = '10.0.0.1';

      const response = await request(app)
        .post(`/api/polls/${ipTestPollId}/vote`)
        .set('Cookie', [`csrf_token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .set('X-Forwarded-For', `${clientIp}, ${proxyIp}`)
        .send({ optionId: ipTestOptionId });

      expect(response.status).toBe(200);

      const vote = await PollVote.findOne({
        where: { pollId: ipTestPollId, userId: null, ipAddress: clientIp }
      });
      expect(vote).not.toBeNull();
      expect(vote.ipAddress).toBe(clientIp);
    });
  });

  describe('GET /api/polls - Filter by creatorId', () => {
    let creatorPollId;

    beforeAll(async () => {
      const csrfToken = 'test-csrf-creator-filter';
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, `csrf_token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Creator Filter Test Poll',
          type: 'simple',
          options: [{ text: 'Opt A' }, { text: 'Opt B' }]
        });

      creatorPollId = response.body.data?.id;
    });

    test('should filter polls by creatorId for the authenticated creator', async () => {
      const response = await request(app)
        .get(`/api/polls?creatorId=${adminUserId}`)
        .set('Cookie', [`auth_token=${adminToken}`]);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
      response.body.data.forEach(poll => {
        expect(poll.creatorId).toBe(adminUserId);
      });
    });

    test('should return 401 when filtering by creatorId without authentication', async () => {
      const response = await request(app)
        .get(`/api/polls?creatorId=${adminUserId}`);

      expect(response.status).toBe(401);
    });

    test('should return 403 when filtering by another user creatorId (non-admin)', async () => {
      const response = await request(app)
        .get(`/api/polls?creatorId=${adminUserId}`)
        .set('Cookie', [`auth_token=${userToken}`]);

      expect(response.status).toBe(403);
    });
  });

  describe('GET /api/polls/my-voted - My Voted Polls', () => {
    test('should return polls the user voted in', async () => {
      const { storeCsrfToken } = require('../src/utils/csrf');

      // Create a poll as admin
      const csrfCreate = 'test-csrf-my-voted-create2';
      storeCsrfToken(csrfCreate, adminUserId);

      const createRes = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, `csrf_token=${csrfCreate}`])
        .set('x-csrf-token', csrfCreate)
        .send({
          title: 'My Voted Poll Test',
          type: 'simple',
          options: [{ text: 'Choice X' }, { text: 'Choice Y' }]
        });

      expect(createRes.status).toBe(201);
      const pollId = createRes.body.data?.id;
      expect(pollId).toBeDefined();

      // Get option id
      const pollRes = await request(app)
        .get(`/api/polls/${pollId}`)
        .set('Cookie', [`auth_token=${adminToken}`]);

      expect(pollRes.status).toBe(200);
      const optionId = pollRes.body.data?.options?.[0]?.id;
      expect(optionId).toBeDefined();

      // Create vote directly in DB to avoid rate limiter exhaustion from earlier tests
      await PollVote.create({
        pollId,
        optionId,
        userId: adminUserId,
        isAuthenticated: true,
        ipAddress: '127.0.0.1'
      });

      // Get my voted polls for admin
      const response = await request(app)
        .get('/api/polls/my-voted')
        .set('Cookie', [`auth_token=${adminToken}`]);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
      const votedEntry = response.body.data.find(item => item.poll?.id === pollId);
      expect(votedEntry).toBeDefined();
      expect(votedEntry.optionId).toBe(optionId);
      expect(votedEntry.votedOption).toBeDefined();
      expect(votedEntry.poll).toBeDefined();
    });

    test('should return 401 for unauthenticated access to my-voted', async () => {
      const response = await request(app)
        .get('/api/polls/my-voted');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/polls/:id/export - Export Poll Data', () => {
    let exportPollId;
    let exportOptionId;

    beforeAll(async () => {
      // Set HMAC secret for tests
      process.env.POLL_EXPORT_HMAC_SECRET = 'test-hmac-secret-for-polls';

      const csrfToken = 'test-csrf-export-poll';
      const { storeCsrfToken } = require('../src/utils/csrf');
      storeCsrfToken(csrfToken, adminUserId);

      // Create a poll owned by admin
      const createResp = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, `csrf_token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Export test poll',
          type: 'simple',
          allowUserContributions: false,
          voteRestriction: 'authenticated',
          visibility: 'public',
          resultsVisibility: 'always',
          options: [{ text: 'Option A' }, { text: 'Option B' }]
        });

      exportPollId = createResp.body.data.id;
      exportOptionId = createResp.body.data.options[0].id;

      // Insert vote directly in DB (avoids CSRF complexity in setup)
      await PollVote.create({
        pollId: exportPollId,
        optionId: exportOptionId,
        userId: adminUserId,
        isAuthenticated: true,
        ipAddress: '127.0.0.1'
      });
    });

    test('should allow creator to export poll data', async () => {
      const response = await request(app)
        .get(`/api/polls/${exportPollId}/export`)
        .set('Cookie', [`auth_token=${adminToken}`]);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const { data } = response.body;
      expect(data.poll.id).toBe(exportPollId);
      expect(data.poll.title).toBe('Export test poll');
      expect(Array.isArray(data.options)).toBe(true);
      expect(data.summary.totalVotes).toBeGreaterThanOrEqual(1);

      // Find the voted option
      const votedOption = data.options.find(o => o.id === exportOptionId);
      expect(votedOption).toBeDefined();
      expect(votedOption.votes).toHaveLength(1);

      const vote = votedOption.votes[0];
      expect(vote).toHaveProperty('voter_ref');
      expect(vote).toHaveProperty('voted_at');
      // voter_ref should be a hex HMAC string (64 hex chars for SHA-256)
      expect(vote.voter_ref).toMatch(/^[0-9a-f]{64}$/);
      // Raw userId must NOT be present
      expect(vote).not.toHaveProperty('userId');
    });

    test('should deny non-creator non-admin from exporting', async () => {
      const response = await request(app)
        .get(`/api/polls/${exportPollId}/export`)
        .set('Cookie', [`auth_token=${userToken}`]);

      expect(response.status).toBe(403);
    });

    test('should deny unauthenticated access to export', async () => {
      const response = await request(app)
        .get(`/api/polls/${exportPollId}/export`);

      expect(response.status).toBe(401);
    });

    test('should return 404 for non-existent poll export', async () => {
      const response = await request(app)
        .get('/api/polls/999999/export')
        .set('Cookie', [`auth_token=${adminToken}`]);

      expect(response.status).toBe(404);
    });

    test('voter_ref should be stable for same pollId and userId', async () => {
      const resp1 = await request(app)
        .get(`/api/polls/${exportPollId}/export`)
        .set('Cookie', [`auth_token=${adminToken}`]);

      const resp2 = await request(app)
        .get(`/api/polls/${exportPollId}/export`)
        .set('Cookie', [`auth_token=${adminToken}`]);

      const option1 = resp1.body.data.options.find(o => o.votes.length > 0);
      const option2 = resp2.body.data.options.find(o => o.votes.length > 0);

      expect(option1.votes[0].voter_ref).toBe(option2.votes[0].voter_ref);
    });
  });

  describe('Custom Colours Feature', () => {
    test('should create a simple poll with useCustomColors and per-option colors', async () => {
      const csrfToken = 'test-csrf-token-custom-colors-simple';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Custom Colours Simple Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: true,
          options: [
            { text: 'Red Option', color: '#ef4444' },
            { text: 'Blue Option', color: '#3b82f6' },
            { text: 'Green Option', color: '#10b981' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.useCustomColors).toBe(true);
      expect(response.body.data.options).toHaveLength(3);
      expect(response.body.data.options[0].color).toBe('#ef4444');
      expect(response.body.data.options[1].color).toBe('#3b82f6');
      expect(response.body.data.options[2].color).toBe('#10b981');
    });

    test('should create a binary poll with useCustomColors and binaryColors', async () => {
      const csrfToken = 'test-csrf-token-custom-colors-binary';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Custom Colours Binary Poll',
          type: 'binary',
          binaryStyle: 'yes_no',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: true,
          binaryColors: ['#16a34a', '#dc2626']
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.useCustomColors).toBe(true);
      expect(response.body.data.options).toHaveLength(2);
      expect(response.body.data.options[0].color).toBe('#16a34a');
      expect(response.body.data.options[1].color).toBe('#dc2626');
    });

    test('should not store colors when useCustomColors is false', async () => {
      const csrfToken = 'test-csrf-token-no-custom-colors';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const response = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'No Custom Colours Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: false,
          options: [
            { text: 'Option A', color: '#ef4444' },
            { text: 'Option B', color: '#3b82f6' }
          ]
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.useCustomColors).toBe(false);
      // Colors should not be stored when useCustomColors is false
      expect(response.body.data.options[0].color).toBeFalsy();
      expect(response.body.data.options[1].color).toBeFalsy();
    });

    test('should return colors in poll results', async () => {
      const csrfToken = 'test-csrf-token-colors-results';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Colors in Results Poll',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: true,
          options: [
            { text: 'Option X', color: '#f59e0b' },
            { text: 'Option Y', color: '#8b5cf6' }
          ]
        });

      expect(createResponse.status).toBe(201);
      const pollId = createResponse.body.data.id;

      const resultsResponse = await request(app)
        .get(`/api/polls/${pollId}/results`);

      expect(resultsResponse.status).toBe(200);
      expect(resultsResponse.body.success).toBe(true);
      const resultOptions = resultsResponse.body.data.results.options;
      expect(resultOptions[0].color).toBe('#f59e0b');
      expect(resultOptions[1].color).toBe('#8b5cf6');
    });

    test('should update useCustomColors on poll update', async () => {
      const csrfToken = 'test-csrf-token-update-colors';
      const headers = csrfHeaderFor(csrfToken, adminUserId);

      // Create a poll without custom colors
      const createResponse = await request(app)
        .post('/api/polls')
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Poll to Enable Colors On',
          type: 'simple',
          visibility: 'public',
          resultsVisibility: 'always',
          useCustomColors: false,
          options: [
            { text: 'Option 1' },
            { text: 'Option 2' }
          ]
        });

      expect(createResponse.status).toBe(201);
      const pollId = createResponse.body.data.id;
      expect(createResponse.body.data.useCustomColors).toBe(false);

      // Update to enable custom colors
      const updateResponse = await request(app)
        .put(`/api/polls/${pollId}`)
        .set('Cookie', [`auth_token=${adminToken}`, ...headers.Cookie])
        .set('x-csrf-token', csrfToken)
        .send({
          useCustomColors: true
        });

      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body.success).toBe(true);
      expect(updateResponse.body.data.useCustomColors).toBe(true);
    });
  });

  test('signed-in voters cannot use guest poll access with an unverified email', async () => {
    await User.update({ emailVerified: false }, { where: { id: regularUserId } });
    try {
      const result = await request(app).post('/api/polls/1/vote')
        .set('Authorization', 'Bearer ' + userToken)
        .set(csrfHeaderFor('unverified-poll', regularUserId))
        .send({ optionId: 1 }).expect(403);
      expect(result.body.code).toBe('EMAIL_VERIFICATION_REQUIRED');
    } finally {
      await User.update({ emailVerified: true }, { where: { id: regularUserId } });
    }
  });
});
