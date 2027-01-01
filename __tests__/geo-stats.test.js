const request = require('supertest');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('../src/config/securityHeaders');
const { storeCsrfToken } = require('../src/utils/csrf');
const {
  sequelize,
  User,
  Location,
  LocationLink,
  Suggestion,
  GeoVisit,
  CountryFunding,
} = require('../src/models');

const authRoutes = require('../src/routes/authRoutes');
const geoStatsRoutes = require('../src/routes/geoStatsRoutes');

process.env.JWT_SECRET = 'geo-stats-test-secret';
process.env.NODE_ENV = 'test';

const app = express();
app.set('trust proxy', true);
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/admin/geo-stats', geoStatsRoutes);

function csrfHeadersFor(token, userId) {
  storeCsrfToken(token, userId);
  return {
    Cookie: [`csrf_token=${token}`],
    'x-csrf-token': token,
  };
}

async function registerAndLogin(username, role = 'viewer') {
  await User.create({
    username,
    email: `${username}@test.com`,
    password: 'Test1234!',
    role,
    firstNameNative: username,
    lastNameNative: 'User',
  });
  const user = await User.findOne({ where: { username } });
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: `${username}@test.com`, password: 'Test1234!' });
  const authCookie = loginRes.headers['set-cookie']?.find((c) => c.startsWith('auth_token='));
  const token = authCookie?.split(';')[0].replace('auth_token=', '');
  return { token, id: user.id };
}

describe('Geo Stats Admin API', () => {
  let adminToken;
  let adminId;
  let viewerToken;
  let visitorUser;
  let grLocation;
  let frLocation;

  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });
    ({ token: adminToken, id: adminId } = await registerAndLogin('geo_admin', 'admin'));
    ({ token: viewerToken } = await registerAndLogin('geo_viewer', 'viewer'));
    visitorUser = await User.create({
      username: 'geo_visitor',
      email: 'geo_visitor@test.com',
      password: 'Test1234!',
      role: 'viewer',
      firstNameNative: 'Visitor',
      lastNameNative: 'User',
    });

    [grLocation, frLocation] = await Promise.all([
      Location.create({ name: 'Greece', type: 'country', slug: 'greece', code: 'GR' }),
      Location.create({ name: 'France', type: 'country', slug: 'france', code: 'FR' }),
    ]);

    await LocationLink.create({
      location_id: grLocation.id,
      entity_type: 'article',
      entity_id: 999,
    });

    const adminUser = await User.findByPk(adminId);
    await Suggestion.create({
      title: 'Greek suggestion',
      body: 'A sufficiently long body for suggestion coverage.',
      authorId: adminUser.id,
      locationId: grLocation.id,
    });

    const now = new Date();
    const tenDaysAgo = new Date(now);
    tenDaysAgo.setDate(now.getDate() - 10);

    await GeoVisit.bulkCreate([
      {
        countryCode: 'GR',
        countryName: 'Greece',
        isAuthenticated: true,
        userId: visitorUser.id,
        isDiaspora: true,
        sessionHash: 'a'.repeat(64),
        ipAddress: '1.1.1.1',
        path: '/',
        userAgent: 'Mozilla/5.0 Real Browser',
      },
      {
        countryCode: 'GR',
        countryName: 'Greece',
        isAuthenticated: false,
        isDiaspora: false,
        sessionHash: 'b'.repeat(64),
        ipAddress: '2.2.2.2',
        path: '/articles',
        userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      },
      {
        countryCode: 'FR',
        countryName: 'France',
        isAuthenticated: false,
        isDiaspora: false,
        sessionHash: 'c'.repeat(64),
        ipAddress: '3.3.3.3',
        path: '/',
        userAgent: 'Mozilla/5.0 Safari',
      },
      {
        countryCode: 'FR',
        countryName: 'France',
        isAuthenticated: true,
        isDiaspora: false,
        sessionHash: 'd'.repeat(64),
        ipAddress: '4.4.4.4',
        path: '/old',
        userAgent: 'Mozilla/5.0 Bingbot',
        createdAt: tenDaysAgo,
        updatedAt: tenDaysAgo,
      },
    ]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('GET /visits rejects non-admin users', async () => {
    const res = await request(app)
      .get('/api/admin/geo-stats/visits')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('applies traffic filters to all visit tables and keeps sitewide sign-in counts separate', async () => {
    const { SignInAttempt } = require('../src/models');
    const attempt = await SignInAttempt.create({
      id: 'expired', method: 'email', outcome: 'pending', expiresAt: new Date(Date.now() - 60000),
    });
    const bot = await GeoVisit.create({ path: '/login', userAgent: 'HeadlessChrome/128', countryCode: 'GR' });
    try {
      const read = trafficType => request(app).get('/api/admin/geo-stats/visits')
        .query({ trafficType, countryCode: 'GR' }).set('Authorization', 'Bearer ' + adminToken).expect(200);
      const { body: { data } } = await read('human');
      expect(data.totalVisits).toBe(1);
      expect(data.byCountry[0].visits).toBe(1);
      expect(data.topPaths).toEqual([{ path: '/', visits: 1 }]);
      expect(data.recentVisits).toHaveLength(1);
      expect(data.ipGroups).toHaveLength(1);
      expect(data.loginViews).toEqual({ human: 0, crawler: 1, suspected: 0 });
      expect(data.signInStats.email).toMatchObject({ started: 1, expired: 1, pending: 0 });
      const bots = (await read('crawler')).body.data;
      expect(bots.totalVisits).toBe(2);
      expect(bots.signInStats).toEqual(data.signInStats);
      expect(bots.recentVisits.every(row => row.trafficType === 'crawler')).toBe(true);
    } finally {
      await attempt.destroy();
      await bot.destroy();
    }
  });

  it('GET /visits returns aggregated data for period filters', async () => {
    const res = await request(app)
      .get('/api/admin/geo-stats/visits')
      .query({ period: '7d' })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.period).toBe('7d');
    expect(res.body.data.totalVisits).toBe(3);
    const gr = res.body.data.byCountry.find((row) => row.countryCode === 'GR');
    expect(gr).toMatchObject({
      countryName: 'Greece',
      visits: 2,
      authenticated: 1,
      diaspora: 1,
    });
    expect(res.body.data.topPaths.length).toBeGreaterThan(0);
    expect(res.body.data.trafficSummary).toMatchObject({ human: 2, crawler: 1 });
    expect(res.body.data.crawlerGroups).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'google', label: 'Google', visits: 1, trafficType: 'crawler' }),
    ]));
    expect(res.body.data.ipGroups).toEqual(expect.arrayContaining([
      expect.objectContaining({ ipAddress: '2.2.2.2', crawlerKey: 'google', visits: 1 }),
    ]));
    expect(res.body.data.recentVisits.length).toBeGreaterThan(0);
    expect(res.body.data.recentVisits[0]).toEqual(expect.objectContaining({
      ipAddress: expect.any(String),
      path: expect.any(String),
      countryCode: expect.any(String),
      trafficType: expect.any(String),
      crawlerLabel: expect.any(String),
      createdAt: expect.any(String),
    }));
    const visitWithUser = res.body.data.recentVisits.find((row) => row.userId === visitorUser.id);
    expect(visitWithUser).toBeTruthy();
    expect(visitWithUser.username).toBe('geo_visitor');
  });

  it('counts the full period before limiting activity and excludes only the requesting account', async () => {
    const read = (params) => request(app).get('/api/admin/geo-stats/visits')
      .query({ period: '7d', ...params }).set('Authorization', `Bearer ${adminToken}`);
    const path = '/grouping-test';
    await GeoVisit.bulkCreate(Array.from({ length: 105 }, (_, index) => ({
      userId: adminId, isAuthenticated: true, path, ipAddress: `192.0.2.${1 + index % 2}`,
    })));
    try {
      const key = `account:${adminId}`;
      const { body } = await read({ expanded: key, detailPage: 2 });
      expect(body.data.recentVisits).toHaveLength(100);
      const group = body.data.activityGroups.find(row => row.key === key);
      expect(group.viewCount).toBe(105);
      expect(group.details).toHaveLength(5);
      expect(body.data.activityGroups.some(row => !row.isAuthenticated)).toBe(true);
      const hidden = await read({ hideMine: true });
      expect(hidden.body.data.totalVisits).toBe(3);
      expect(hidden.body.data.activityGroups.some(row => row.key === key)).toBe(false);
      expect(hidden.body.data.topPaths.some(row => row.path === path)).toBe(false);
    } finally {
      await GeoVisit.destroy({ where: { path } });
    }
  });

  it('keeps suspected anonymous automation separate from unknown traffic in every view table', async () => {
    const row = await GeoVisit.create({
      path: '/suspected-test', countryCode: 'CN', ipAddress: '222.141.5.73', userAgent: 'Mozilla/5.0',
    });
    try {
      const read = trafficType => request(app).get('/api/admin/geo-stats/visits')
        .query({ trafficType, countryCode: 'CN' }).set('Authorization', 'Bearer ' + adminToken).expect(200);
      const suspected = (await read('suspected')).body.data;
      expect(suspected.totalVisits).toBe(1);
      expect(suspected.trafficSummary).toMatchObject({ human: 0, crawler: 0, suspected: 1 });
      expect(suspected.byCountry[0].visits).toBe(1);
      expect(suspected.topPaths).toEqual([{ path: '/other', visits: 1 }]);
      expect(suspected.activityGroups[0].trafficType).toBe('suspected');
      expect(suspected.ipGroups[0].trafficType).toBe('suspected');
      expect(suspected.recentVisits[0].trafficType).toBe('suspected');
      expect((await read('human')).body.data.totalVisits).toBe(0);
    } finally { await row.destroy(); }
  });

  it('records only consented optional page events, verifies account instead of trusting body and supports revocation', async () => {
    const { ProductVisit } = require('../src/models');
    const visitorId = '918dda42-70c5-43dc-855d-e972682ea7a3';
    const track = (body, ua = 'Mozilla/5.0', ip = '203.0.113.1') => request(app)
      .post('/api/admin/geo-stats/product-track').set('user-agent', ua)
      .set('x-forwarded-for', ip).send(body);
    await track({ visitorId }).expect(400);
    await track({ visitorId: '203.0.113.1', analyticsConsent: true }).expect(400);
    const crawler = await track({ visitorId, analyticsConsent: true }, 'Googlebot/2.1').expect(200);
    expect(crawler.body.recorded).toBe(false);
    const suspect = await track({ visitorId, analyticsConsent: true }, 'Mozilla/5.0', '222.141.5.73').expect(200);
    expect(suspect.body.recorded).toBe(false);
    expect(await ProductVisit.count()).toBe(0);
    await track({ visitorId, analyticsConsent: true, userId: adminId, path: '/irrelevant' }).expect(200);
    let rows = await ProductVisit.findAll({ raw: true });
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBeNull();
    expect(rows[0].browserKey).toBe(crypto.createHash('sha256').update(visitorId).digest('hex'));
    expect(rows[0]).not.toHaveProperty('path');
    expect(rows[0]).not.toHaveProperty('ipAddress');
    expect(rows[0]).not.toHaveProperty('userAgent');
    await request(app).post('/api/admin/geo-stats/product-track')
      .set('user-agent', 'Mozilla/5.0').set('Authorization', 'Bearer ' + adminToken)
      .send({ visitorId, analyticsConsent: true }).expect(200);
    rows = await ProductVisit.findAll({ raw: true });
    expect(rows).toHaveLength(2);
    expect(rows.some(row => row.userId === adminId)).toBe(true);
    await request(app).post('/api/admin/geo-stats/product-revoke')
      .send({ visitorId: rows[0].browserKey }).expect(400);
    await request(app).post('/api/admin/geo-stats/product-revoke').send({ visitorId }).expect(200);
    expect(await ProductVisit.count()).toBe(0);
  });

  it('joins real new account creation and retained votes in mature cohorts, not anonymous IP history', async () => {
    const { ProductVisit, SuggestionVote } = require('../src/models');
    const daysAgo = days => new Date(Date.now() - days * 86400000);
    const account = await User.create({
      username: 'geo_funnel_account', email: 'geo-funnel@test.com', password: 'Test1234!',
      firstNameNative: 'Geo', lastNameNative: 'Funnel', role: 'viewer', createdAt: daysAgo(39),
    });
    const suggestion = await Suggestion.findOne();
    const browserKey = 'f'.repeat(64);
    try {
      await ProductVisit.bulkCreate([
        { browserKey, userId: null, createdAt: daysAgo(40) },
        { browserKey, userId: account.id, createdAt: daysAgo(39) },
        { browserKey, userId: account.id, createdAt: daysAgo(33) },
        { browserKey, userId: account.id, createdAt: daysAgo(10) },
      ]);
      await SuggestionVote.create({
        userId: account.id, targetType: 'suggestion', targetId: suggestion.id, value: 1, createdAt: daysAgo(38),
      });
      const res = await request(app).get('/api/admin/geo-stats/visits')
        .query({ period: '30d' }).set('Authorization', 'Bearer ' + adminToken).expect(200);
      const a = res.body.data.productAnalytics;
      expect(a.unavailable).toBeUndefined();
      expect(a.funnel).toMatchObject({ eligibleBrowsers: 1, registered: 1, firstVoters: 1 });
      expect(a.browsers).toMatchObject({ active: 1, returning: 1 });
      expect(a.browserRetention.find(row => row.days === 30)).toMatchObject({ eligible: 1, returned: 1, rate: 100 });
      expect(JSON.stringify(a)).not.toContain(browserKey);
      const { getProductAnalytics } = require('../src/services/productAnalytics');
      const report = async () => (await getProductAnalytics({ now: daysAgo(36).getTime() })).participation;
      expect(await report()).toMatchObject({ firstTimeVoters: 1, registeredAccounts: 1 });
      await ProductVisit.destroy({ where: { browserKey } });
      await ProductVisit.create({ browserKey, userId: account.id, createdAt: daysAgo(37) });
      expect(await report()).toMatchObject({ firstTimeVoters: 0, registeredAccounts: 1 });
      await ProductVisit.destroy({ where: { browserKey } });
      expect(await report()).toMatchObject({ firstTimeVoters: 0, registeredAccounts: 0 });
    } finally {
      await ProductVisit.destroy({ where: { browserKey } });
      await SuggestionVote.destroy({ where: { userId: account.id } });
      await account.destroy();
    }
  });

  it('hides old identifiers during a hold and refuses manual deletion', async () => {
    const saved = process.env.SECURITY_LOG_HOLD_UNTIL;
    const visit = await GeoVisit.create({ userId: adminId, isAuthenticated: true, countryCode: 'ZZ',
      ipAddress: '192.0.2.234', path: '/profile/private', userAgent: 'secret-agent',
      createdAt: new Date(Date.now() - 8 * 86400000) });
    process.env.SECURITY_LOG_HOLD_UNTIL = new Date(Date.now() + 86400000).toISOString();
    try {
      const res = await request(app).get('/api/admin/geo-stats/visits').query({ period: 'all', countryCode: 'ZZ' })
        .set('Authorization', 'Bearer ' + adminToken).expect(200);
      expect(res.body.data.cleanupOnHold).toBe(true);
      expect(JSON.stringify(res.body.data)).not.toMatch(/192\.0\.2\.234|geo_admin|secret-agent|profile\/private/);
      await request(app).delete('/api/admin/geo-stats/visits').query({ olderThanDays: 7 })
        .set('Authorization', 'Bearer ' + adminToken).set(csrfHeadersFor('csrf-geo-held', adminId)).expect(409);
      expect((await visit.reload()).ipAddress).toBe('192.0.2.234');
    } finally {
      if (saved === undefined) delete process.env.SECURITY_LOG_HOLD_UNTIL;
      else process.env.SECURITY_LOG_HOLD_UNTIL = saved;
      await visit.destroy();
    }
  });

  it('DELETE /visits validates olderThanDays query', async () => {
    const invalidRes = await request(app)
      .delete('/api/admin/geo-stats/visits')
      .query({ olderThanDays: -1 })
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-visits-invalid', adminId));

    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.success).toBe(false);
  });

  it('DELETE /visits deletes old visit logs for admin', async () => {
    const beforeCount = await GeoVisit.count();
    expect(beforeCount).toBeGreaterThan(0);

    const res = await request(app)
      .delete('/api/admin/geo-stats/visits')
      .query({ olderThanDays: 7 })
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-visits-delete', adminId));

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('older than 7 days');

    const oldVisit = await GeoVisit.findOne({ where: { path: '/old' } });
    expect(oldVisit).toBeNull();
  });

  it('GET /countries includes funding and hasContent fields', async () => {
    await CountryFunding.create({
      locationId: grLocation.id,
      goalAmount: 500.00,
      currentAmount: 250.00,
      status: 'funding',
    });

    const res = await request(app)
      .get('/api/admin/geo-stats/countries')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const gr = res.body.data.find((row) => row.countryCode === 'GR');
    expect(gr.locationId).toBe(grLocation.id);
    expect(gr.hasContent).toBe(true);
    expect(gr.funding).toMatchObject({
      status: 'funding',
      goalAmount: 500,
      currentAmount: 250,
    });
  });

  it('POST/PUT/DELETE country-funding works for admin with CSRF', async () => {
    const createRes = await request(app)
      .post('/api/admin/geo-stats/country-funding')
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-create', adminId))
      .send({
        locationId: frLocation.id,
        goalAmount: 700,
        donationUrl: 'https://example.com/donate-fr',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    const createdId = createRes.body.data.id;

    const updateRes = await request(app)
      .put(`/api/admin/geo-stats/country-funding/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-update', adminId))
      .send({
        currentAmount: 700,
        donorCount: 5,
        status: 'unlocked',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);
    expect(updateRes.body.data.status).toBe('unlocked');
    expect(updateRes.body.data.unlockedByUserId).toBe(adminId);
    expect(updateRes.body.data.unlockedAt).toBeTruthy();

    const deleteRes = await request(app)
      .delete(`/api/admin/geo-stats/country-funding/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-delete', adminId));

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);
  });

  it('POST/PUT country-funding rejects invalid numeric values', async () => {
    const createRes = await request(app)
      .post('/api/admin/geo-stats/country-funding')
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-create-invalid-number', adminId))
      .send({
        locationId: frLocation.id,
        goalAmount: -1,
      });

    expect(createRes.status).toBe(400);
    expect(createRes.body.success).toBe(false);
    expect(createRes.body.message).toBe('goalAmount must be a positive number.');

    const existingFunding = await CountryFunding.findOne({ where: { locationId: grLocation.id } });
    expect(existingFunding).toBeTruthy();

    const updateRes = await request(app)
      .put(`/api/admin/geo-stats/country-funding/${existingFunding.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set(csrfHeadersFor('csrf-geo-update-invalid-number', adminId))
      .send({
        currentAmount: -10,
      });

    expect(updateRes.status).toBe(400);
    expect(updateRes.body.success).toBe(false);
    expect(updateRes.body.message).toBe('currentAmount must be a non-negative number.');
  });

  it('GET /country-funding/:locationId/public returns funding without auth', async () => {
    const res = await request(app)
      .get(`/api/admin/geo-stats/country-funding/${grLocation.id}/public`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeTruthy();
    expect(res.body.data.locationId).toBe(grLocation.id);
    expect(res.body.data.location).toBeTruthy();
    expect(res.body.data.location.id).toBe(grLocation.id);
  });

  it('GET /country-funding/:locationId/public validates locationId', async () => {
    const res = await request(app)
      .get('/api/admin/geo-stats/country-funding/not-a-number/public');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /track stores sanitized visit payload (IP from x-forwarded-for)', async () => {
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '::ffff:185.230.31.201')
      .set('cf-ipcountry', 'GR')
      .set('User-Agent', 'Mozilla/5.0 Test Browser')
      .send({
        path: '/locations/gr',
        countryCode: 'gr-1',
        locale: 'el-GR',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.countryCode).toBe('GR');
    expect(saved.countryName).toBe('Greece');
    expect(saved.ipAddress).toBe('185.230.31.201');
    expect(saved.userAgent).toBeNull();
    expect(saved.path).toBe('/locations');
    expect(saved.locale).toBe('el');
    expect(saved.isAuthenticated).toBe(false);
    expect(saved.userId).toBeNull();
    expect(saved.sessionHash).toBeNull();
  });

  it('POST /track prefers server country headers over client-supplied countryCode', async () => {
    const path = '/track-server-country-wins';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('cf-ipcountry', 'CY')
      .send({
        path,
        countryCode: 'US',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.countryCode).toBe('CY');
    expect(saved.countryName).toBe('Cyprus');
  });

  it('POST /track ignores client-supplied ipAddress body field (spoofing prevention)', async () => {
    const path = '/track-body-ip-ignored';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '9.9.9.9')
      .send({
        path,
        countryCode: 'GR',
        ipAddress: '1.2.3.4', // should be ignored
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    // The x-forwarded-for header takes precedence over the body IP
    expect(saved.ipAddress).toBe('9.9.9.9');
  });

  it('POST /track uses request IP when no IP headers are provided', async () => {
    const path = '/locations/request-ip';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '9.9.9.9, 10.0.0.1')
      .send({
        path,
        countryCode: 'GR',
        locale: 'en',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('9.9.9.9');
    expect(saved.sessionHash).toBeNull();
  });

  it('POST /track verifies cookie auth_token to identify authenticated user', async () => {
    const token = jwt.sign({ id: adminId }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const path = '/locations/with-cookie-token';

    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('Cookie', [`auth_token=${token}`])
      .send({
        path,
        countryCode: 'GR',
        locale: 'el',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.isAuthenticated).toBe(true);
    expect(saved.userId).toBe(adminId);
  });

  it('POST /track ignores body credentials when no session is present', async () => {
    const token = jwt.sign({ id: adminId }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const path = '/locations/with-body-token';

    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .send({
        path,
        countryCode: 'GR',
        locale: 'el',
        token,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.isAuthenticated).toBe(false);
    expect(saved.userId).toBeNull();
  });

  it('POST /track rejects an unverified/forged body token (stays anonymous)', async () => {
    // A token signed with a different secret should not grant authentication
    const forgedToken = jwt.sign({ id: adminId }, 'wrong-secret', { expiresIn: '1h' });
    const path = '/locations/forged-token';

    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .send({
        path,
        countryCode: 'GR',
        token: forgedToken,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.isAuthenticated).toBe(false);
    expect(saved.userId).toBeNull();
  });

  it('POST /track normalizes invalid and pseudo country codes to null', async () => {
    const testCases = [
      { path: '/norm-xx', code: 'XX' },
      { path: '/norm-empty', code: '' },
      { path: '/norm-t1', code: 'T1' },
    ];

    for (const { path, code } of testCases) {
      const res = await request(app)
        .post('/api/admin/geo-stats/track')
        .send({ path, countryCode: code });

      expect(res.status).toBe(200);
      const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
      expect(saved).toBeTruthy();
      expect(saved.countryCode).toBeNull();
      expect(saved.countryName).toBeNull();
    }
  });

  it('POST /track validates required path field', async () => {
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .send({ countryCode: 'GR' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('path is required.');
  });

  it('POST /track stores visit without countryCode (unresolved country)', async () => {
    const path = '/track-no-country';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .send({ path, locale: 'el' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.countryCode).toBeNull();
    expect(saved.countryName).toBeNull();
  });

  it('POST /track stores visit with loopback IP from header (tracking not dropped)', async () => {
    const path = '/track-loopback';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '127.0.0.1')
      .send({ path });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('127.0.0.1');
  });

  it('POST /track stores visit with private IP from header (tracking not dropped)', async () => {
    const path = '/track-private';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '10.0.0.1')
      .send({ path });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('10.0.0.1');
    expect(saved.countryCode).toBeNull();
  });

  it('POST /track strips port from IPv4 in x-forwarded-for header', async () => {
    const path = '/track-forwarded-port';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '203.0.113.10:443, 10.0.0.2')
      .send({ path, countryCode: 'US' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('203.0.113.10');
    expect(saved.sessionHash).toBeNull();
  });

  it('POST /track unwraps bracketed IPv6 in x-forwarded-for header', async () => {
    const path = '/track-bracketed-ipv6';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('x-forwarded-for', '[2001:db8::1]:8080')
      .send({ path, countryCode: 'GR' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('2001:db8::1');
  });

  it('POST /track uses the Express proxy chain even when a conflicting CF header is present', async () => {
    const path = '/track-cf-ip';
    const res = await request(app)
      .post('/api/admin/geo-stats/track')
      .set('cf-connecting-ip', '8.8.8.8')
      .set('x-forwarded-for', '1.1.1.1')
      .send({ path, countryCode: 'US' });

    expect(res.status).toBe(200);
    const saved = await GeoVisit.findOne({ order: [['id', 'DESC']] });
    expect(saved).toBeTruthy();
    expect(saved.ipAddress).toBe('1.1.1.1');
  });
});
