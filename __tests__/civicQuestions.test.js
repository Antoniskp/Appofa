const request = require('supertest');
const {
  sequelize,
  User,
  Location,
  CivicQuestion,
  CivicQuestionVote,
} = require('../src/models');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../src/config/securityHeaders');

const authRoutes = require('../src/routes/authRoutes');
const civicQuestionRoutes = require('../src/routes/civicQuestionRoutes');
const { storeCsrfToken } = require('../src/utils/csrf');

process.env.JWT_SECRET = 'test-jwt-secret-civic-questions';
process.env.NODE_ENV = 'test';

const app = express();
app.set('trust proxy', true);
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/civic-questions', civicQuestionRoutes);

const csrfHeadersFor = (token, userId) => {
  storeCsrfToken(token, userId);
  return {
    Cookie: [`csrf_token=${token}`],
    'x-csrf-token': token,
  };
};

async function registerAndLogin(username, role = 'viewer', homeLocationId = null) {
  await User.create({
    emailVerified: true,
    username,
    email: `${username}@test.com`,
    password: 'Test1234!',
    role,
    homeLocationId,
  });

  const user = await User.findOne({ where: { email: `${username}@test.com` } });
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: `${username}@test.com`, password: 'Test1234!' });

  const authCookie = loginRes.headers['set-cookie']?.find((cookie) => cookie.startsWith('auth_token='));
  const token = authCookie?.split(';')[0].replace('auth_token=', '');

  return { token, id: user.id };
}

describe('Civic Questions API', () => {
  let creator;
  let voter;
  let outsider;
  let localLocation;
  let testQuestionId;

  const creatorCsrf = 'csrf-civic-creator';
  const voterCsrf = 'csrf-civic-voter';

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });

    localLocation = await Location.create({
      name: 'Test Municipality',
      type: 'municipality',
      slug: 'test-municipality',
    });

    creator = await registerAndLogin('civic_creator', 'viewer', localLocation.id);
    voter = await registerAndLogin('civic_voter', 'viewer', localLocation.id);
    await require('../src/models').MunicipalDeclaration.create({
      userId: voter.id, kind: 'resident', locationId: localLocation.id, status: 'declared', slot: 'current', declaredAt: new Date(),
    });
    outsider = await registerAndLogin('civic_outsider', 'viewer', null);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test('scope totals respect visibility, status and search across pages and destinations', async () => {
    const ithaca = await Location.create({ name: 'Ithaca', type: 'municipality', slug: 'ithaca' });
    const foreign = await Location.create({ name: 'Romania', type: 'country', slug: 'romania' });
    const greek = await Location.create({ name: 'Hellas', type: 'country', slug: 'hellas', code: 'GR' });
    await CivicQuestion.bulkCreate([
      {}, { locationId: greek.id }, { locationId: foreign.id },
      { locationId: ithaca.id, sourceType: 'municipal_council' },
      { locationId: localLocation.id, sourceType: 'other' },
      { locationId: localLocation.id, visibility: 'private' },
      { locationId: ithaca.id, status: 'closed' },
    ].map(fields => ({ creatorId: creator.id, title: 'Scope example', sourceType: 'parliament', visibility: 'public', ...fields })));
    try {
      for (const [countryCode, count] of [['GR', 2], ['RO', 1], ['CY', 0], ['ALL', 3]]) {
        const { body } = await request(app).get('/api/civic-questions').query({
          includeScopes: true, countryCode, scope: 'parliament', status: 'open', search: 'Scope example',
        }).expect(200);
        expect(body.pagination.total).toBe(count);
        expect(body.scopes.parliament).toBe(count);
        if (countryCode === 'ALL') expect(body.data.map(q => q.countryCode).sort()).toEqual(['GR', 'GR', 'RO']);
        expect(body.data.some(q => q.locationId === foreign.id)).toBe(['RO', 'ALL'].includes(countryCode));
      }
      for (const sortBy of ['newest', 'most_voted']) {
        const { body } = await request(app).get('/api/civic-questions').query({
          includeScopes: true, scope: 'parliament', limit: 1, status: 'open', search: 'Scope example', sortBy,
        }).expect(200);
        expect(body.pagination.total).toBe(2);
        expect(body.data).toHaveLength(1);
        expect(body.scopes).toMatchObject({ all: 5, parliament: 2, ithaca: 1, other: 1,
          locations: [{ id: localLocation.id, count: 1 }] });
      }
    } finally {
      await CivicQuestion.destroy({ where: { title: 'Scope example' } });
      await Location.destroy({ where: { id: [ithaca.id, foreign.id, greek.id] } });
    }
  });

  test('Greece and municipality topics stay separate and council results are hidden until close', async () => {
    const country = await Location.create({ name: 'Greece', type: 'country', slug: 'greece' });
    const category = 'Council deadline test';
    const common = { category, creatorId: creator.id, visibility: 'public' };
    const council = await CivicQuestion.create({ ...common, title: 'Council proposal', sourceType: 'municipal_council',
      locationId: localLocation.id, resultsVisibility: 'after_deadline', deadline: new Date(Date.now() + 3600000) });
    const national = await CivicQuestion.create({ ...common, title: 'National proposal', locationId: country.id, sourceType: 'parliament' });
    const list = async query => (await request(app).get('/api/civic-questions').query({ category, ...query }).expect(200)).body.data;
    const greece = await list({ locationId: country.id, status: 'open', search: 'proposal' });
    expect(greece.map(row => row.id)).toEqual([national.id]);
    const headers = csrfHeadersFor(voterCsrf, voter.id);
    const vote = await request(app).post('/api/civic-questions/' + council.id + '/vote')
      .set('Cookie', ['auth_token=' + voter.token, ...headers.Cookie]).set('x-csrf-token', voterCsrf)
      .send({ choice: 'agree' }).expect(200);
    const hidden = { voteCounts: null, totalVotes: null, percentages: null, canViewResults: false };
    expect(vote.body.data).toMatchObject({ ...hidden, myVote: 'agree' });
    const local = { locationId: localLocation.id };
    for (const sortBy of ['newest', 'most_voted']) {
      expect(await list({ ...local, sortBy })).toMatchObject([{ ...hidden, id: council.id }]);
    }
    await council.update({ deadline: new Date(Date.now() - 1000) });
    expect(await list({ ...local, status: 'closed' })).toMatchObject([{ id: council.id, voteCounts: { agree: 1 } }]);
    await council.destroy();
    await national.destroy();
  });

  test('rejects unauthenticated creation', async () => {
    const response = await request(app)
      .post('/api/civic-questions')
      .send({ title: 'Should fail', sourceType: 'parliament' });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  test('searches public questions in the selected location tree', async () => {
    const parent = await Location.create({ name: 'Search Region', type: 'prefecture', slug: 'question-search-region' });
    const town = await Location.create({ name: 'Search Town', type: 'municipality', slug: 'question-search-town', parent_id: parent.id });
    const [regional, local] = await CivicQuestion.bulkCreate([
      { title: 'Regional reuse plan', locationId: parent.id, visibility: 'public' },
      { title: 'Local reuse collection', locationId: town.id, visibility: 'public' },
      { title: 'Private reuse discussion', locationId: town.id, visibility: 'private' },
      { title: 'National reuse proposal', visibility: 'public' },
    ].map((question) => ({ ...question, creatorId: creator.id })));

    const response = await request(app)
      .get('/api/civic-questions')
      .query({ search: 'reuse', locationId: parent.id, locationScope: 'tree', publicOnly: true })
      .set('Authorization', `Bearer ${creator.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.map((question) => question.id).sort()).toEqual([regional.id, local.id].sort());
  });

  test('runs a consultation from approved publication through public decision evaluation', async () => {
    const admin = await registerAndLogin('consultation_admin', 'admin');
    const publisher = await registerAndLogin('consultation_publisher');
    const endpoint = '/api/civic-questions';
    const as = (req, account) => {
      const csrf = csrfHeadersFor(`csrf-consultation-${account.id}`, account.id);
      return req.set({ ...csrf, Cookie: [...csrf.Cookie, `auth_token=${account.token}`] });
    };
    const setPublisher = name => as(request(app).put(`${endpoint}/consultations/publishers/${publisher.id}`), admin).send({ name });
    const publish = (account, payload) => as(request(app).post(`${endpoint}/consultations`), account).send(payload);
    const input = {
      title: 'Should we support this proposal?',
      simplified: 'The MP is deciding whether to support the proposal in Parliament.',
      deadline: new Date(Date.now() + 60000).toISOString(),
      sourceName: 'Spoofed official name',
      visibility: 'private',
    };

    expect((await publish(publisher, input)).status).toBe(403);
    expect((await setPublisher('Alex Example')).status).toBe(400);
    await User.update({ isVerified: true }, { where: { id: publisher.id } });
    expect((await as(request(app).put(`${endpoint}/consultations/publishers/${publisher.id}`), publisher).send({ name: 'Self approved' })).status).toBe(403);
    expect((await setPublisher('Alex Example')).status).toBe(200);
    expect((await publish(publisher, { ...input, deadline: '2020-01-01T00:00:00.000Z' })).status).toBe(400);

    const created = await publish(publisher, input);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ sourceType: 'parliament', visibility: 'public', creatorId: publisher.id, parliamentaryConsultation: { publisherName: 'Alex Example' } });
    const id = created.body.data.id;
    const url = `${endpoint}/${id}`;
    const decision = {
      decision: 'I supported the proposal.',
      reasoning: 'The result confirmed that citizens wanted the proposal to move forward.',
      evidenceUrl: 'https://example.test/parliamentary-record',
    };

    try {
      const ordinary = await as(request(app).post(endpoint), voter).send({ title: 'Ordinary parliamentary topic', sourceType: 'parliament', parliamentaryConsultation: { publisherName: 'Spoofed' } });
      expect(ordinary.status).toBe(201);
      expect(ordinary.body.data.parliamentaryConsultation).toBeNull();
      const publicList = await request(app).get(endpoint).query({ parliamentaryConsultations: 'true' });
      expect(publicList.status).toBe(200);
      expect(publicList.body.data.map(question => question.id)).toEqual([id]);
      await CivicQuestion.destroy({ where: { id: ordinary.body.data.id } });

      expect((await as(request(app).put(url), publisher).send({ title: 'A different question' })).status).toBe(409);
      expect((await as(request(app).post(`${url}/vote`), voter).send({ choice: 'agree' })).status).toBe(200);
      expect((await as(request(app).put(`${url}/consultation-evaluation`), voter).send({ choice: 'reflects' })).status).toBe(409);
      expect((await as(request(app).post(`${url}/consultation-decision`), publisher).send(decision)).status).toBe(409);
      await CivicQuestion.update({ deadline: new Date(Date.now() - 1000) }, { where: { id } });
      expect((await as(request(app).post(`${url}/consultation-decision`), admin).send(decision)).status).toBe(403);
      expect((await as(request(app).post(`${url}/consultation-decision`), publisher).send({ ...decision, evidenceUrl: 'javascript:alert(1)' })).status).toBe(400);
      expect((await as(request(app).post(`${url}/consultation-decision`), publisher).send(decision)).status).toBe(201);
      expect((await as(request(app).post(`${url}/consultation-decision`), publisher).send(decision)).status).toBe(409);
      const published = await request(app).get(url);
      expect(published.body.data.parliamentaryConsultation.response).toMatchObject(decision);
      expect(published.body.data.voteCounts.agree).toBe(1);

      const evaluate = (account, choice) => as(request(app).put(`${url}/consultation-evaluation`), account).send({ choice });
      expect((await request(app).put(`${url}/consultation-evaluation`).send({ choice: 'reflects' })).status).toBe(401);
      expect((await evaluate(voter, 'reflects')).status).toBe(200);
      expect((await evaluate(voter, 'partly')).status).toBe(200);
      expect((await evaluate(outsider, 'does_not_reflect')).status).toBe(200);
      const evaluation = await request(app).get(`${url}/consultation-evaluation`);
      expect(evaluation.body.data).toEqual({ counts: { reflects: 0, partly: 1, does_not_reflect: 1 }, myEvaluation: null });
      expect((await as(request(app).get(`${url}/consultation-evaluation`), voter)).body.data.myEvaluation).toBe('partly');
      expect((await setPublisher(null)).status).toBe(200);
      expect((await publish(publisher, input)).status).toBe(403);
    } finally {
      await CivicQuestion.destroy({ where: { id } });
    }
  });

  test('category choices span pages, split compound categories and respect visibility', async () => {
    const created = await CivicQuestion.bulkCreate([
      { category: 'Energy / Consumers', visibility: 'public' },
      { category: 'Energy / Tax', visibility: 'public', status: 'closed' },
      { category: 'Members', visibility: 'private' },
      { category: 'Local category', visibility: 'locals_only', locationId: localLocation.id },
    ].map((fields) => ({ title: 'Category visibility test', creatorId: creator.id, sourceType: 'parliament', ...fields })));
    try {
      const anonymous = await request(app).get('/api/civic-questions/categories');
      expect(anonymous.status).toBe(200);
      expect(anonymous.body.data).toEqual(['Consumers', 'Energy', 'Tax']);
      const member = await request(app).get('/api/civic-questions/categories').set('Cookie', [`auth_token=${outsider.token}`]);
      expect(member.body.data).toEqual(['Consumers', 'Energy', 'Members', 'Tax']);
      const local = await request(app).get('/api/civic-questions/categories').set('Cookie', [`auth_token=${voter.token}`]);
      expect(local.body.data).toContain('Local category');
    } finally {
      await CivicQuestion.destroy({ where: { id: created.map((question) => question.id) } });
    }
  });

  test('country filters include local descendants and apply before ranking featured issues and categories', async () => {
    const country = await Location.create({ name: 'Romania', type: 'country', slug: 'romania', code: 'RO' });
    const city = await Location.create({ name: 'Cluj', type: 'municipality', slug: 'cluj', parent_id: country.id });
    const issue = await CivicQuestion.create({ title: 'Local Romanian issue', category: 'Cluj local', locationId: city.id,
      creatorId: creator.id, sourceType: 'municipal_council', visibility: 'public' });
    try {
      await CivicQuestionVote.create({ civicQuestionId: issue.id, userId: voter.id, choice: 'agree' });
      const get = async (path, countryCode) => (await request(app).get('/api/civic-questions' + path)
        .query({ countryCode }).expect(200)).body.data;
      expect((await get('/featured', 'RO')).id).toBe(issue.id);
      expect((await get('/featured', 'GR'))?.id).not.toBe(issue.id);
      expect(await get('/categories', 'RO')).toContain('Cluj local');
      expect(await get('/categories', 'GR')).not.toContain('Cluj local');
      expect(await get('', 'RO')).toEqual([expect.objectContaining({ id: issue.id })]);
      expect(await get('?sortBy=most_voted&search=Romanian', 'ALL')).toContainEqual(expect.objectContaining({ countryCode: 'RO' }));
    } finally {
      await issue.destroy();
      await city.destroy();
      await country.destroy();
    }
  });

  test('features recent participation across issues, excluding expired and inaccessible issues', async () => {
    const createdIds = [];
    const makeQuestion = async (overrides = {}) => {
      const question = await CivicQuestion.create({ title: 'Featured issue test', creatorId: creator.id, sourceType: 'parliament', ...overrides });
      createdIds.push(question.id);
      return question;
    };
    const vote = (question, userId, daysAgo = 0) => CivicQuestionVote.create({
      civicQuestionId: question.id, userId, choice: 'agree',
      createdAt: new Date(Date.now() - daysAgo * 86400000),
    });
    try {
      const old = await makeQuestion();
      await vote(old, creator.id, 8);
      await vote(old, voter.id, 8);
      await vote(old, outsider.id, 8);
      // Updating an old vote must not count as a new participation.
      await CivicQuestionVote.update({ choice: 'disagree' }, { where: { civicQuestionId: old.id } });
      expect((await request(app).get('/api/civic-questions/featured')).body.data).toBeNull();

      const winner = await makeQuestion({ resultsVisibility: 'after_vote' });
      await vote(winner, creator.id);
      await vote(winner, voter.id);
      const runnerUp = await makeQuestion();
      await vote(runnerUp, creator.id);
      for (const overrides of [
        { status: 'closed' }, { status: 'archived' },
        { deadline: new Date(Date.now() - 1000) },
        { visibility: 'private' },
        { visibility: 'locals_only', locationId: localLocation.id },
      ]) {
        const excluded = await makeQuestion(overrides);
        for (const userId of [creator.id, voter.id, outsider.id]) await vote(excluded, userId);
      }
      const response = await request(app).get('/api/civic-questions/featured');
      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(winner.id);
      expect(response.body.data.recentParticipants).toBe(2);
      expect(response.body.data.voteCounts).toBeUndefined();
      expect(response.body.data.percentages).toBeUndefined();

      // Ties are resolved consistently by newest issue ID.
      await vote(runnerUp, voter.id);
      expect((await request(app).get('/api/civic-questions/featured')).body.data.id).toBe(runnerUp.id);
      const localResponse = await request(app).get('/api/civic-questions/featured').set('Authorization', `Bearer ${voter.token}`);
      expect(localResponse.body.data.id).toBe(createdIds[createdIds.length - 1]);
      const outsiderResponse = await request(app).get('/api/civic-questions/featured').set('Authorization', `Bearer ${outsider.token}`);
      expect(outsiderResponse.body.data.id).toBe(createdIds[createdIds.length - 2]);
    } finally {
      await CivicQuestion.destroy({ where: { id: createdIds } });
    }
  });

  test('creates civic question with authenticated user', async () => {
    const headers = csrfHeadersFor(creatorCsrf, creator.id);

    const response = await request(app)
      .post('/api/civic-questions')
      .set('Authorization', `Bearer ${creator.token}`)
      .set('Cookie', [`auth_token=${creator.token}`, ...headers.Cookie])
      .set('x-csrf-token', creatorCsrf)
      .send({
        title: 'Should the municipality fund a new park?',
        sourceType: 'municipal_council',
        sourceName: 'Municipal Council',
        locationId: localLocation.id,
        voteRestriction: 'locals_only',
        visibility: 'public',
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.title).toBe('Should the municipality fund a new park?');
    expect(response.body.data.voteCounts).toEqual({ agree: 0, disagree: 0, present: 0 });

    testQuestionId = response.body.data.id;
  });

  test('requires a location for locals_only visibility', async () => {
    const headers = csrfHeadersFor('csrf-civic-local-visibility-create', creator.id);

    const response = await request(app)
      .post('/api/civic-questions')
      .set('Authorization', `Bearer ${creator.token}`)
      .set('Cookie', [`auth_token=${creator.token}`, ...headers.Cookie])
      .set('x-csrf-token', 'csrf-civic-local-visibility-create')
      .send({
        title: 'Should local-only questions require a location?',
        sourceType: 'municipal_council',
        visibility: 'locals_only',
        voteRestriction: 'authenticated',
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toMatch(/Location is required/);
  });

  test('rejects update that makes local visibility locationless', async () => {
    const headers = csrfHeadersFor('csrf-civic-local-visibility-update', creator.id);

    const response = await request(app)
      .put(`/api/civic-questions/${testQuestionId}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .set('Cookie', [`auth_token=${creator.token}`, ...headers.Cookie])
      .set('x-csrf-token', 'csrf-civic-local-visibility-update')
      .send({
        visibility: 'locals_only',
        voteRestriction: 'authenticated',
        locationId: null,
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toMatch(/Location is required/);
  });

  test('lists civic questions publicly', async () => {
    const response = await request(app).get('/api/civic-questions');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(Array.isArray(response.body.data)).toBe(true);
    expect(response.body.data.length).toBeGreaterThan(0);
  });

  test('supports list filters for sourceType, location, status, and category', async () => {
    const athens = await Location.create({
      name: 'Athens Center',
      type: 'municipality',
      slug: 'athens-center',
    });

    await CivicQuestion.create({
      title: 'Athens transport investment package',
      sourceType: 'parliament',
      sourceName: 'Parliament',
      category: 'Transport',
      status: 'open',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: athens.id,
      creatorId: creator.id,
    });

    await CivicQuestion.create({
      title: 'Regional budget revision',
      sourceType: 'regional_council',
      category: 'Economy',
      status: 'closed',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: localLocation.id,
      creatorId: creator.id,
    });

    const response = await request(app)
      .get('/api/civic-questions')
      .query({
        sourceType: 'parliament',
        status: 'open',
        category: 'Trans',
        location: 'Athens',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.length).toBe(1);
    expect(response.body.data[0].title).toBe('Athens transport investment package');
  });

  test('sorts by closing soon', async () => {
    const now = Date.now();
    const soonQuestion = await CivicQuestion.create({
      title: 'Closing soon civic question',
      sourceType: 'municipal_council',
      category: 'phase2-closing-sort',
      status: 'open',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: localLocation.id,
      creatorId: creator.id,
      deadline: new Date(now + 60 * 60 * 1000),
    });

    const laterQuestion = await CivicQuestion.create({
      title: 'Closing later civic question',
      sourceType: 'municipal_council',
      category: 'phase2-closing-sort',
      status: 'open',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: localLocation.id,
      creatorId: creator.id,
      deadline: new Date(now + 4 * 24 * 60 * 60 * 1000),
    });

    const response = await request(app)
      .get('/api/civic-questions')
      .query({
        category: 'phase2-closing-sort',
        sortBy: 'closing_soon',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data[0].id).toBe(soonQuestion.id);
    expect(response.body.data[1].id).toBe(laterQuestion.id);
  });

  test('sorts by most voted', async () => {
    const moreVoted = await CivicQuestion.create({
      title: 'Most voted question',
      sourceType: 'parliament',
      category: 'phase2-most-voted-sort',
      status: 'open',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: localLocation.id,
      creatorId: creator.id,
    });

    const lessVoted = await CivicQuestion.create({
      title: 'Less voted question',
      sourceType: 'parliament',
      category: 'phase2-most-voted-sort',
      status: 'open',
      visibility: 'public',
      voteRestriction: 'authenticated',
      locationId: localLocation.id,
      creatorId: creator.id,
    });

    await CivicQuestionVote.bulkCreate([
      { civicQuestionId: moreVoted.id, userId: creator.id, choice: 'agree' },
      { civicQuestionId: moreVoted.id, userId: voter.id, choice: 'agree' },
      { civicQuestionId: lessVoted.id, userId: creator.id, choice: 'present' },
    ]);

    const response = await request(app)
      .get('/api/civic-questions')
      .query({
        category: 'phase2-most-voted-sort',
        sortBy: 'most_voted',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data[0].id).toBe(moreVoted.id);
    expect(response.body.data[0].totalVotes).toBeGreaterThan(response.body.data[1].totalVotes);
  });

  test('open and closing-soon filters exclude expired and undated questions appropriately', async () => {
    const now = Date.now();
    const category = 'lifecycle-filter-regression';
    const rows = await CivicQuestion.bulkCreate([
      { title: 'Expired participation', creatorId: creator.id, category, deadline: new Date(now - 3600000) },
      { title: 'Closing tomorrow', creatorId: creator.id, category, deadline: new Date(now + 86400000) },
      { title: 'Open without deadline', creatorId: creator.id, category },
      { title: 'Closing next month', creatorId: creator.id, category, deadline: new Date(now + 30 * 86400000) },
    ]);
    const open = await request(app).get('/api/civic-questions').query({ status: 'open', category });
    expect(open.status).toBe(200);
    expect(open.body.data.map(q => q.id)).not.toContain(rows[0].id);
    expect(open.body.pagination.total).toBe(3);
    const soon = await request(app).get('/api/civic-questions').query({ closingSoon: 'true', category });
    expect(soon.body.data.map(q => q.id)).toEqual([rows[1].id]);
    const closed = await request(app).get('/api/civic-questions').query({ status: 'closed', category });
    expect(closed.body.data.map(q => q.id)).toEqual([rows[0].id]);
  });

  test('official decisions filter independently of participation before pagination', async () => {
    const category = 'decision filter';
    const rows = await CivicQuestion.bulkCreate([
      { title: 'Council outcome', sourceStatus: 'Εγκρίθηκε στις 23/11/2026 · Ομοφωνία' },
      { title: 'Council opinion', sourceStatus: 'Ομόφωνη αρνητική γνωμοδότηση στις 27/10/2026', status: 'closed' },
      { title: 'Unknown agenda', sourceStatus: 'Ημερήσια διάταξη · Δεν έχει επαληθευτεί τελική απόφαση' },
      { title: 'Draft budget', sourceStatus: 'Ολοκλήρωση επεξεργασίας προσχεδίου' },
      { title: 'Council override', decisionStatus: 'unknown', sourceStatus: 'Εγκρίθηκε στις 23/11/2026' },
      { title: 'Future vote', decisionStatus: 'pending' },
      { title: 'Deferred vote', decisionStatus: 'postponed' },
      { title: 'Published law', sourceStatus: 'Ολοκλήρωση — Ν. 5362, ΦΕΚ 199 Α΄/26.11.2026', status: 'closed' },
      { title: 'Restricted vote', decisionStatus: 'approved', visibility: 'private' },
    ].map(row => ({ category, creatorId: creator.id, ...row })));
    const list = async query => (await request(app).get('/api/civic-questions').query({ category, ...query }).expect(200)).body;
    const decided = await list({ decision: 'decided', limit: 1 });
    expect(decided.pagination.total).toBe(3);
    expect(decided.data).toHaveLength(1);
    expect((await list({ decision: 'decided', status: 'open' })).data).toMatchObject([{ id: rows[0].id, decisionStage: 'approved' }]);
    expect((await list({ decision: 'decided', status: 'closed', search: 'opinion' })).data).toMatchObject([{ id: rows[1].id, decisionStage: 'negative_opinion' }]);
    expect((await list({ decision: 'pending' })).data).toMatchObject([{ id: rows[5].id }]);
    expect((await list({ decision: 'postponed' })).data).toMatchObject([{ id: rows[6].id }]);
    await request(app).get('/api/civic-questions?decision=bogus').expect(400);
  });

  test('stores decisions, requires a verified matching tally and clears stale comparisons', async () => {
    const admin = await registerAndLogin('civic_reviewer', 'admin');
    const send = (user, payload, id) => {
      const csrf = 'csrf-review-' + user.id;
      const headers = csrfHeadersFor(csrf, user.id);
      return (id ? request(app).put('/api/civic-questions/' + id) : request(app).post('/api/civic-questions'))
        .set('Authorization', 'Bearer ' + user.token)
        .set('Cookie', ['auth_token=' + user.token, ...headers.Cookie]).set('x-csrf-token', csrf).send(payload);
    };
    const fields = {
      title: 'Approve the new timetable?', originalLink: 'https://example.org/council',
      decisionStatus: 'approved', decisionDate: '2026-10-10', decisionSummary: 'The new timetable was approved.',
    };
    const officialVotes = { for: 8, against: 3, abstain: 0, verified: true, sameMotion: true };
    const result = await send(creator, fields).expect(201);
    const id = result.body.data.id;
    expect(result.body.data).toMatchObject({ ...fields, decisionStage: 'approved', status: 'open' });
    await send(creator, { officialVotes }, id).expect(400);
    await send(admin, { originalLink: null }, id).expect(400);
    await send(admin, { decisionDate: '2026-02-30' }, id).expect(400);
    for (const invalid of [{ sameMotion: false }, { verified: false }, { against: -1 }, { abstain: 0.1 }]) {
      await send(admin, { officialVotes: { ...officialVotes, ...invalid } }, id).expect(400);
    }
    const updated = await send(admin, { officialVotes }, id).expect(200);
    expect(updated.body.data.officialVotes).toEqual(officialVotes);
    const edited = await send(creator, { title: 'A different question?' }, id).expect(200);
    expect(edited.body.data.officialVotes).toBeNull();
    const pending = await send(creator, { decisionStatus: 'pending' }, id).expect(200);
    expect(pending.body.data).toMatchObject({ decisionDate: null, decisionSummary: null, decisionStage: 'pending' });
  });

  test('my-area filter includes ancestors and still respects visibility', async () => {
    const parent = await Location.create({ name: 'Parent Region', slug: 'civic-parent-region', type: 'prefecture' });
    await localLocation.update({ parent_id: parent.id });
    const category = 'my-area-regression';
    const shared = await CivicQuestion.create({ title: 'Regional public question', creatorId: creator.id, category, locationId: parent.id });
    await CivicQuestion.create({ title: 'Unrelated local question', creatorId: creator.id, category, locationId: null, visibility: 'private' });
    const response = await request(app).get('/api/civic-questions').set('Authorization', `Bearer ${voter.token}`).query({ myArea: 'true', category });
    expect(response.status).toBe(200);
    expect(response.body.data.map(q => q.id)).toEqual([shared.id]);
    const anonymous = await request(app).get('/api/civic-questions').query({ myArea: 'true', category });
    expect(anonymous.status).toBe(400);
  });

  test('round-trips official context and rejects invalid source dates', async () => {
    const csrf = 'csrf-source-context';
    const headers = csrfHeadersFor(csrf, creator.id);
    const sendUpdate = payload => request(app).put(`/api/civic-questions/${testQuestionId}`)
      .set('Authorization', `Bearer ${creator.token}`)
      .set('Cookie', [`auth_token=${creator.token}`, ...headers.Cookie])
      .set('x-csrf-token', csrf).send(payload);
    const response = await sendUpdate({ officialTitle: 'Full official title for the record', sourceStatus: 'In committee', sourceCheckedAt: '2026-10-12' });
    expect(response.status).toBe(200);
    expect(response.body.data.officialTitle).toBe('Full official title for the record');
    expect(response.body.data.sourceStatus).toBe('In committee');
    expect(response.body.data.sourceCheckedAt).toContain('2026-10-12');
    expect((await sendUpdate({ sourceCheckedAt: 'not-a-date' })).status).toBe(400);
  });

  test('rejects invalid sort parameter', async () => {
    const response = await request(app)
      .get('/api/civic-questions')
      .query({ sortBy: 'random' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  test('records vote and supports changing vote', async () => {
    const headers = csrfHeadersFor(voterCsrf, voter.id);

    const firstVote = await request(app)
      .post(`/api/civic-questions/${testQuestionId}/vote`)
      .set('Authorization', `Bearer ${voter.token}`)
      .set('Cookie', [`auth_token=${voter.token}`, ...headers.Cookie])
      .set('x-csrf-token', voterCsrf)
      .send({ choice: 'agree' });

    expect(firstVote.status).toBe(200);
    expect(firstVote.body.success).toBe(true);
    expect(firstVote.body.data.myVote).toBe('agree');
    expect(firstVote.body.data.voteCounts.agree).toBe(1);

    const secondVote = await request(app)
      .post(`/api/civic-questions/${testQuestionId}/vote`)
      .set('Authorization', `Bearer ${voter.token}`)
      .set('Cookie', [`auth_token=${voter.token}`, ...headers.Cookie])
      .set('x-csrf-token', voterCsrf)
      .send({ choice: 'present' });

    expect(secondVote.status).toBe(200);
    expect(secondVote.body.data.myVote).toBe('present');
    expect(secondVote.body.data.voteCounts.agree).toBe(0);
    expect(secondVote.body.data.voteCounts.present).toBe(1);

    const votesInDb = await CivicQuestionVote.findAll({ where: { civicQuestionId: testQuestionId, userId: voter.id } });
    expect(votesInDb).toHaveLength(1);
  });

  test('blocks locals_only vote for outsider without local scope', async () => {
    const headers = csrfHeadersFor('csrf-civic-outsider', outsider.id);

    const response = await request(app)
      .post(`/api/civic-questions/${testQuestionId}/vote`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .set('Cookie', [`auth_token=${outsider.token}`, ...headers.Cookie])
      .set('x-csrf-token', 'csrf-civic-outsider')
      .send({ choice: 'disagree' });

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });

  test('blocks voting when civic question is closed', async () => {
    await CivicQuestion.update({ status: 'closed' }, { where: { id: testQuestionId } });

    const headers = csrfHeadersFor(voterCsrf, voter.id);
    const response = await request(app)
      .post(`/api/civic-questions/${testQuestionId}/vote`)
      .set('Authorization', `Bearer ${voter.token}`)
      .set('Cookie', [`auth_token=${voter.token}`, ...headers.Cookie])
      .set('x-csrf-token', voterCsrf)
      .send({ choice: 'agree' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  test('returns results endpoint data', async () => {
    const response = await request(app)
      .get(`/api/civic-questions/${testQuestionId}/results`)
      .set('Authorization', `Bearer ${creator.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toHaveProperty('voteCounts');
    expect(response.body.data.voteCounts).toHaveProperty('agree');
    expect(response.body.data.voteCounts).toHaveProperty('disagree');
    expect(response.body.data.voteCounts).toHaveProperty('present');
  });

  test('either role needs its own confirmation when a question requires verification', async () => {
    const question = await CivicQuestion.create({
      title: 'Local participation', creatorId: creator.id, locationId: localLocation.id,
      voteRestriction: 'locals_only', localAudience: 'both', requireModeratorVerification: true,
    });
    const headers = csrfHeadersFor(voterCsrf, voter.id);
    const vote = choice => request(app).post('/api/civic-questions/' + question.id + '/vote')
      .set('Cookie', ['auth_token=' + voter.token, ...headers.Cookie]).set('x-csrf-token', voterCsrf).send({ choice });
    await vote('agree').expect(403);
    const resident = await require('../src/models').MunicipalDeclaration.findOne({ where: { userId: voter.id, kind: 'resident' } });
    await resident.update({ status: 'confirmed' });
    await vote('agree').expect(200);
    await resident.update({ status: 'revoked' });
    await vote('disagree').expect(403);
  });
});
