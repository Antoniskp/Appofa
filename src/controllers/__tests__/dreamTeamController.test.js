const request = require('supertest');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../../config/securityHeaders');
const {
  sequelize,
  User,
  Location,
  GovernmentPosition,
  GovernmentCurrentHolder,
  DreamTeamVote,
  Formation,
  FormationPick,
} = require('../../models');
const authRoutes = require('../../routes/authRoutes');
const dreamTeamRoutes = require('../../routes/dreamTeamRoutes');
const personRoutes = require('../../routes/personRoutes');

const app = express();
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/dream-team', dreamTeamRoutes);
app.use('/api/persons', personRoutes);

describe('Dream Team API Tests', () => {
  let userToken, userId;
  let secondUserToken, secondUserId;
  let cyNationalityUserToken, cyNationalityUserId;
  let cyHomeLocationUserToken, cyHomeLocationUserId;
  let positionId;
  let cyPositionId;
  let candidateUserId;

  const csrfToken = 'test-csrf-dreamteam';
  const csrfHeaders = (uid, authToken) => {
    const { storeCsrfToken } = require('../../utils/csrf');
    storeCsrfToken(csrfToken, uid);
    return {
      Cookie: [`csrf_token=${csrfToken}`, `auth_token=${authToken}`],
      'x-csrf-token': csrfToken,
    };
  };

  const withToken = (token) => ({ Cookie: [`auth_token=${token}`] });

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    const registerAndLogin = async (username) => {
      await request(app).post('/api/auth/register').send({
        termsVersion: '2027-01', age16Confirmed: true,
        username,
        email: `${username}@dt.test`,
        password: 'Test1234!',
      });
      const user = await User.findOne({ where: { username } });
      await user.update({ emailVerified: true });
      const loginRes = await request(app).post('/api/auth/login').send({
        email: `${username}@dt.test`,
        password: 'Test1234!',
      });
      const authCookie = loginRes.headers['set-cookie'].find((c) => c.startsWith('auth_token='));
      const token = authCookie.split(';')[0].replace('auth_token=', '');
      return { token, id: user.id };
    };

    ({ token: userToken, id: userId } = await registerAndLogin('dt_user1'));
    ({ token: secondUserToken, id: secondUserId } = await registerAndLogin('dt_user2'));
    ({ token: cyNationalityUserToken, id: cyNationalityUserId } = await registerAndLogin('dt_user_cy_nationality'));
    ({ token: cyHomeLocationUserToken, id: cyHomeLocationUserId } = await registerAndLogin('dt_user_cy_home'));

    await User.update({ nationality: 'CY' }, { where: { id: cyNationalityUserId } });

    // Seed a GR government position (used by voting tests)
    const pos = await GovernmentPosition.create({
      slug: 'prime_minister_test',
      title: 'Πρωθυπουργός',
      titleEn: 'Prime Minister',
      positionTypeKey: 'prime_minister',
      scope: 'national',
      countryCode: 'GR',
      order: 1,
      isActive: true,
    });
    positionId = pos.id;

    // Seed CY government positions (simulates the migration)
    const cyJson = require('../../../config/countries/CY.json');
    for (const p of cyJson.positions) {
      const [position] = await GovernmentPosition.findOrCreate({
        where: { slug: p.slug },
        defaults: {
          slug: p.slug,
          title: p.title,
          titleEn: p.titleEn || null,
          positionTypeKey: p.positionTypeKey,
          scope: p.scope || 'national',
          countryCode: 'CY',
          order: p.order,
          isActive: true,
        },
      });
      if (!cyPositionId) cyPositionId = position.id;
    }

    const cyCountry = await Location.create({
      name: 'Cyprus',
      type: 'country',
      code: 'CY',
      slug: 'cyprus-test-country',
    });
    const cyMunicipality = await Location.create({
      name: 'Nicosia',
      type: 'municipality',
      slug: 'nicosia-test-municipality',
      parent_id: cyCountry.id,
    });
    await User.update({ homeLocationId: cyMunicipality.id }, { where: { id: cyHomeLocationUserId } });

    // Create a candidate user to vote for
    const candidateUser = await User.create({
      username: 'dt_candidate1',
      email: 'dt_candidate1@dt.test',
      password: null,
      role: 'viewer',
      firstNameNative: 'Δοκιμαστικός',
      lastNameNative: 'Πολιτικός',
    });
    candidateUserId = candidateUser.id;

    await GovernmentCurrentHolder.create({
      positionId,
      userId: candidateUserId,
      since: '2025-01-01',
      isActive: true,
    });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('resolves public portraits for existing teams without revealing restricted profiles', async () => {
    const person = await User.create({
      slug: 'public-member', claimStatus: 'unclaimed', profileVisibility: 'public',
      photo: 'https://example.org/current.jpg', firstNameNative: 'Μαρία',
    });
    const hidden = await User.create({
      username: 'private-member', profileVisibility: 'hidden', avatar: '/uploads/private.jpg',
    });
    const team = await Formation.create({ userId, name: 'Portrait test', isPublic: true, shareSlug: 'portraits' });
    await FormationPick.bulkCreate([
      { formationId: team.id, positionSlug: 'prothypoyrgos', candidateUserId: person.id },
      { formationId: team.id, positionSlug: 'proedros-voulis', candidateUserId: hidden.id, personName: 'Saved name', avatar: '/uploads/private.jpg' },
      { formationId: team.id, positionSlug: 'proedros-dimokratias', personName: 'Legacy', photo: '/uploads/legacy.jpg' },
    ]);

    const res = await request(app).get('/api/dream-team/formations/share/portraits').expect(200);
    expect(res.body.data.picks).toEqual(expect.arrayContaining([
      expect.objectContaining({ profileSlug: person.slug, personName: 'Μαρία', photo: person.photo }),
      expect.objectContaining({ personName: 'Saved name', profileUsername: null, photo: null, avatar: null }),
      expect.objectContaining({ personName: 'Legacy', photo: '/uploads/legacy.jpg' }),
    ]));
    const list = await request(app).get('/api/dream-team/formations/public?limit=1').expect(200);
    expect(list.body.data[0].picks).toHaveLength(3);
    expect(list.body.data[0].picks).toContainEqual(expect.objectContaining({ photo: person.photo }));
    await team.destroy();
    await person.destroy();
    await hidden.destroy();
  });

  it('requires every editor position for full completion and the cabinet badge', async () => {
    const { positions } = require('../../../config/governmentPositions.json');
    const getStats = () => request(app).get('/api/dream-team/formations/my-stats')
      .set(withToken(userToken)).expect(200);
    const team = await Formation.create({ userId, name: 'Progress test' });
    const picks = positions.map(({ slug }, i) => ({
      formationId: team.id, positionSlug: slug, personName: `Person ${i}`,
    }));
    await FormationPick.bulkCreate(picks.slice(1));
    expect((await getStats()).body.data).toMatchObject({
      avgCompletion: Math.round(((positions.length - 1) / positions.length) * 100),
      hasFullCabinet: false,
    });

    await FormationPick.create(picks[0]);
    expect((await getStats()).body.data).toMatchObject({ avgCompletion: 100, hasFullCabinet: true });
    await team.destroy();
  });

  // ── GET /api/dream-team/positions ────────────────────────────────────────

  describe('GET /api/dream-team/positions', () => {
    it('returns 200 with positions array for public request', async () => {
      const res = await request(app).get('/api/dream-team/positions');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('includes votes and myVote fields in each position', async () => {
      const res = await request(app).get('/api/dream-team/positions');
      expect(res.status).toBe(200);
      const position = res.body.data[0];
      expect(position).toHaveProperty('votes');
      expect(position).toHaveProperty('myVote');
      expect(Array.isArray(position.votes)).toBe(true);
    });

    it('returns Cyprus positions when countryCode=CY', async () => {
      const cyJson = require('../../../config/countries/CY.json');
      const res = await request(app).get('/api/dream-team/positions?countryCode=CY');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(cyJson.positions.length);
      res.body.data.forEach((pos) => {
        expect(pos.countryCode).toBe('CY');
      });
    });

    it('returns 500 on DB error (mocked)', async () => {
      const original = GovernmentPosition.findAll;
      GovernmentPosition.findAll = jest.fn().mockRejectedValue(new Error('DB error'));
      const res = await request(app).get('/api/dream-team/positions');
      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      GovernmentPosition.findAll = original;
    });
  });

  // ── GET /api/dream-team/current-holders ───────────────────────────────────

  describe('GET /api/dream-team/current-holders', () => {
    it('returns active GR positions with official current holders by default', async () => {
      const res = await request(app).get('/api/dream-team/current-holders');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const grPosition = res.body.data.find((p) => p.id === positionId);
      expect(grPosition).toBeDefined();
      expect(grPosition.countryCode).toBe('GR');
      expect(Array.isArray(grPosition.currentHolders)).toBe(true);
      expect(grPosition.currentHolders.length).toBeGreaterThan(0);
      expect(grPosition.currentHolders[0].user).toHaveProperty('id', candidateUserId);
      expect(grPosition.currentHolders[0]).toHaveProperty('holderPhoto');
      expect(grPosition.currentHolders[0]).toHaveProperty('holderAvatarColor');
      expect(grPosition).not.toHaveProperty('votes');
      expect(grPosition).not.toHaveProperty('myVote');
    });

    it('filters positions by countryCode', async () => {
      const res = await request(app).get('/api/dream-team/current-holders?countryCode=CY');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      res.body.data.forEach((pos) => {
        expect(pos.countryCode).toBe('CY');
      });
    });

    it('returns positions without holder entries when no holder is assigned', async () => {
      const noHolderPos = await GovernmentPosition.create({
        slug: 'minister_no_holder_test',
        title: 'Υπουργός χωρίς κάτοχο',
        titleEn: 'Minister without holder',
        positionTypeKey: 'minister',
        scope: 'national',
        countryCode: 'GR',
        order: 100,
        isActive: true,
      });

      const res = await request(app).get('/api/dream-team/current-holders?countryCode=GR');
      expect(res.status).toBe(200);
      const item = res.body.data.find((r) => r.id === noHolderPos.id);
      expect(item).toBeDefined();
      expect(item.currentHolders).toEqual([]);
    });

    it('returns 500 on DB error (mocked)', async () => {
      const original = GovernmentPosition.findAll;
      GovernmentPosition.findAll = jest.fn().mockRejectedValue(new Error('DB error'));
      const res = await request(app).get('/api/dream-team/current-holders');
      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      GovernmentPosition.findAll = original;
    });
  });

  // ── POST /api/dream-team/vote ────────────────────────────────────────────

  describe('POST /api/dream-team/vote', () => {
    it('returns 401 when not authenticated', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .send({ positionId, candidateUserId });
      expect(res.status).toBe(401);
    });

    it('returns 400 when positionId is missing', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ candidateUserId });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('returns 400 when candidateUserId is missing', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ positionId });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('returns 404 when position does not exist', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ positionId: 99999, candidateUserId });
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('returns 404 when candidate user does not exist', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ positionId, candidateUserId: 99999 });
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('creates a vote successfully', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ positionId, candidateUserId });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('positionId', positionId);
      expect(res.body.data).toHaveProperty('candidateUserId', candidateUserId);
      expect(res.body.data).toHaveProperty('personName');
      expect(res.body.message).toBe('Ψήφος καταγράφηκε επιτυχώς.');
    });

    it('returns 403 when user nationality is for another configured country', async () => {
      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(cyNationalityUserId, cyNationalityUserToken))
        .send({ positionId, candidateUserId });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Μπορείτε να ψηφίσετε μόνο στη δική σας χώρα.');
    });

    it('returns 403 when user home location resolves to another country', async () => {
      await User.update({ nationality: null }, { where: { id: cyHomeLocationUserId } });

      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(cyHomeLocationUserId, cyHomeLocationUserToken))
        .send({ positionId, candidateUserId });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Μπορείτε να ψηφίσετε μόνο στη δική σας χώρα.');
    });

    it('allows users to vote when their configured country matches the requested position country', async () => {
      const candidate2 = await User.create({
        username: 'dt_candidate_cy',
        email: 'dt_candidate_cy@dt.test',
        password: null,
        role: 'viewer',
        firstNameNative: 'Κυπριακός',
        lastNameNative: 'Υποψήφιος',
      });

      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(cyNationalityUserId, cyNationalityUserToken))
        .send({ positionId: cyPositionId, candidateUserId: candidate2.id });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('positionId', cyPositionId);
    });

    it('upserts (updates) vote when user votes again for same position', async () => {
      // Create a second candidate user
      const candidate2 = await User.create({
        username: 'dt_candidate2',
        email: 'dt_candidate2@dt.test',
        password: null,
        role: 'viewer',
        firstNameNative: 'Άλλος',
        lastNameNative: 'Υποψήφιος',
      });

      const res = await request(app)
        .post('/api/dream-team/vote')
        .set(csrfHeaders(userId, userToken))
        .send({ positionId, candidateUserId: candidate2.id });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.candidateUserId).toBe(candidate2.id);

      // Only one vote should exist for this user+position
      const voteCount = await DreamTeamVote.count({ where: { userId, positionId } });
      expect(voteCount).toBe(1);
    });

    it('enforces unique constraint (userId, positionId) at DB level', async () => {
      // Attempt to insert two votes directly; second should fail
      await DreamTeamVote.destroy({ where: { userId: secondUserId, positionId } });
      await DreamTeamVote.create({ userId: secondUserId, positionId, candidateUserId, personName: 'Test' });
      await expect(
        DreamTeamVote.create({ userId: secondUserId, positionId, candidateUserId, personName: 'Dup' })
      ).rejects.toThrow();
    });
  });

  // ── GET /api/dream-team/results ──────────────────────────────────────────

  describe('GET /api/dream-team/results', () => {
    it('returns 200 with dream team array', async () => {
      const res = await request(app).get('/api/dream-team/results');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('each result has position and winner fields', async () => {
      const res = await request(app).get('/api/dream-team/results');
      expect(res.status).toBe(200);
      const item = res.body.data.find((r) => r.position.id === positionId);
      expect(item).toBeDefined();
      expect(item).toHaveProperty('position');
      expect(item).toHaveProperty('winner');
    });

    it('winner has correct fields when votes exist', async () => {
      const res = await request(app).get('/api/dream-team/results');
      const item = res.body.data.find((r) => r.position.id === positionId);
      if (item.winner) {
        expect(item.winner).toHaveProperty('candidateUserId');
        expect(item.winner).toHaveProperty('personName');
        expect(item.winner).toHaveProperty('voteCount');
        expect(item.winner).toHaveProperty('percentage');
      }
    });

    it('handles position with no votes gracefully (winner is null)', async () => {
      const emptyPos = await GovernmentPosition.create({
        slug: 'minister_empty_test',
        title: 'Υπουργός Δοκιμής',
        positionTypeKey: 'minister',
        scope: 'national',
        countryCode: 'GR',
        order: 99,
        isActive: true,
      });
      const res = await request(app).get('/api/dream-team/results');
      const item = res.body.data.find((r) => r.position.id === emptyPos.id);
      expect(item).toBeDefined();
      expect(item.winner).toBeNull();
      await emptyPos.destroy();
    });
  });

  // ── GET /api/dream-team/my-votes ─────────────────────────────────────────

  describe('GET /api/dream-team/my-votes', () => {
    it('returns 401 when not authenticated', async () => {
      const res = await request(app).get('/api/dream-team/my-votes');
      expect(res.status).toBe(401);
    });

    it('returns current user votes when authenticated', async () => {
      const res = await request(app)
        .get('/api/dream-team/my-votes')
        .set(withToken(userToken));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      // The user voted above, so should have at least one vote
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('only returns votes for the authenticated user', async () => {
      const res = await request(app)
        .get('/api/dream-team/my-votes')
        .set(withToken(userToken));
      expect(res.status).toBe(200);
      res.body.data.forEach((vote) => {
        expect(vote.userId).toBe(userId);
      });
    });
  });

  // ── GET /api/dream-team/countries ───────────────────────────────────────

  describe('GET /api/dream-team/countries', () => {
    it('returns 200 with a countries array', async () => {
      const res = await request(app).get('/api/dream-team/countries');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('includes GR in the countries list', async () => {
      const res = await request(app).get('/api/dream-team/countries');
      const codes = res.body.data.map((c) => c.countryCode);
      expect(codes).toContain('GR');
    });

    it('includes CY in the countries list', async () => {
      const res = await request(app).get('/api/dream-team/countries');
      const codes = res.body.data.map((c) => c.countryCode);
      expect(codes).toContain('CY');
    });

    it('each country entry has countryCode and positionCount fields', async () => {
      const res = await request(app).get('/api/dream-team/countries');
      res.body.data.forEach((c) => {
        expect(c).toHaveProperty('countryCode');
        expect(c).toHaveProperty('positionCount');
        expect(typeof c.positionCount).toBe('number');
        expect(c.positionCount).toBeGreaterThan(0);
      });
    });

    it('CY has the correct number of positions', async () => {
      const cyJson = require('../../../config/countries/CY.json');
      const res = await request(app).get('/api/dream-team/countries');
      const cy = res.body.data.find((c) => c.countryCode === 'CY');
      expect(cy).toBeDefined();
      expect(cy.positionCount).toBe(cyJson.positions.length);
    });
  });

  // ── GET /api/auth/users/search (used by dream-team search bar) ───────────

  describe('GET /api/auth/users/search', () => {
    it('returns only public users for guests', async () => {
      await User.update({ profileVisibility: 'registered' }, { where: { id: userId } });
      const res = await request(app).get('/api/auth/users/search?search=dtuser');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const found = res.body.data.users.find((u) => u.id === userId);
      expect(found).toBeUndefined();
    });

    it('returns registered-visible users for authenticated user', async () => {
      await User.update({ profileVisibility: 'registered' }, { where: { id: userId } });
      const res = await request(app)
        .get('/api/auth/users/search')
        .set(withToken(secondUserToken));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.users)).toBe(true);
      const found = res.body.data.users.find((u) => u.id === userId);
      expect(found).toBeDefined();
    });

    it('does not return hidden users', async () => {
      await User.update({ profileVisibility: 'hidden' }, { where: { id: userId } });
      const res = await request(app)
        .get('/api/auth/users/search')
        .set(withToken(secondUserToken));
      expect(res.status).toBe(200);
      const found = res.body.data.users.find((u) => u.id === userId);
      expect(found).toBeUndefined();
    });

    it('returns empty array when search matches nothing', async () => {
      const res = await request(app)
        .get('/api/auth/users/search?search=zzznomatch999')
        .set(withToken(userToken));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.users).toHaveLength(0);
    });

    it('returns results without search param (default listing)', async () => {
      await User.update({ profileVisibility: 'registered' }, { where: { id: secondUserId } });
      const res = await request(app)
        .get('/api/auth/users/search')
        .set(withToken(userToken));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.users)).toBe(true);
    });
  });

  // ── GET /api/persons/unified-search — nationality filter ─────────────────

  describe('GET /api/persons/unified-search — nationality filter', () => {
    let cypUser, grUser;

    beforeAll(async () => {
      cypUser = await User.create({
        username: 'cyp_user_nation',
        email: 'cyp_user_nation@dt.test',
        password: null,
        role: 'viewer',
        firstNameNative: 'Κυπριακός',
        lastNameNative: 'Χρήστης',
        profileVisibility: 'public',
        nationality: 'CY',
      });
      grUser = await User.create({
        username: 'gr_user_nation',
        email: 'gr_user_nation@dt.test',
        password: null,
        role: 'viewer',
        firstNameNative: 'Ελληνικός',
        lastNameNative: 'Χρήστης',
        profileVisibility: 'public',
        nationality: 'GR',
      });
    });

    afterAll(async () => {
      await User.destroy({ where: { username: ['cyp_user_nation', 'gr_user_nation'] } });
    });

    it('returns only CY users when nationality=CY is requested', async () => {
      const res = await request(app).get('/api/persons/unified-search?nationality=CY');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const ids = res.body.data.results.map((r) => r.id);
      expect(ids).toContain(cypUser.id);
      expect(ids).not.toContain(grUser.id);
    });

    it('returns only GR users when nationality=GR is requested', async () => {
      const res = await request(app).get('/api/persons/unified-search?nationality=GR');
      expect(res.status).toBe(200);
      const ids = res.body.data.results.map((r) => r.id);
      expect(ids).toContain(grUser.id);
      expect(ids).not.toContain(cypUser.id);
    });

    it('returns all nationalities when no nationality filter is provided', async () => {
      const res = await request(app).get('/api/persons/unified-search');
      expect(res.status).toBe(200);
      const ids = res.body.data.results.map((r) => r.id);
      expect(ids).toContain(cypUser.id);
      expect(ids).toContain(grUser.id);
    });

    it('ignores invalid nationality values (non-alpha-2)', async () => {
      const res = await request(app).get('/api/persons/unified-search?nationality=INVALID');
      expect(res.status).toBe(200);
      // Invalid value treated as no filter — both users should appear
      const ids = res.body.data.results.map((r) => r.id);
      expect(ids).toContain(cypUser.id);
      expect(ids).toContain(grUser.id);
    });
  });
});
