const express = require('express');
const request = require('supertest');
const { setTimeout: delay } = require('node:timers/promises');
const Sequelize = require('sequelize');
const { sequelize, FailedSignIn, User } = require('../src/models');
const { generateToken } = require('../src/services/authService');
const { recordFailedSignIn } = require('../src/services/failedSignInService');
const authRoutes = require('../src/routes/authRoutes');
const adminRoutes = require('../src/routes/adminRoutes');
const migration = require('../src/migrations/20261130120000-create-failed-sign-ins');
const { getVisibleAdminNavSections } = require('../components/admin/adminNav');

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

let adminToken;
let moderatorToken;
const path = '/api/admin/failed-sign-ins';
const readLog = (query = '') => request(app).get(`${path}${query}`).set('Authorization', `Bearer ${adminToken}`);
const signIn = (route, payload, ip) => request(app).post(`/api/auth/${route}`).set('X-Forwarded-For', ip).send(payload);

async function waitForLogCount(expected) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await FailedSignIn.count() === expected) return;
    await delay(20);
  }
  expect(await FailedSignIn.count()).toBe(expected);
}

beforeAll(async () => {
  await sequelize.sync({ force: true });
  await FailedSignIn.drop();
  await migration.up(sequelize.getQueryInterface(), Sequelize);
  const admin = await User.create({ username: 'audit-admin', email: 'admin@example.com', role: 'admin', password: 'AdminPass123!' });
  const moderator = await User.create({ username: 'audit-mod', email: 'moderator@example.com', role: 'moderator', password: 'ModPass123!' });
  adminToken = generateToken(admin);
  moderatorToken = generateToken(moderator);
});

afterEach(() => FailedSignIn.destroy({ where: {} }));
afterAll(async () => {
  await migration.down(sequelize.getQueryInterface());
  await sequelize.close();
});

test('records rejected and rate-limited sign-ins without persisting submitted secrets', async () => {
  const password = 'do-not-store-this-passphrase';
  const email = 'Someone@example.com';
  const code = '982407';
  const environment = jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development' });
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      await signIn('login', { email, password }, '192.0.2.5').expect(401);
    }
    await signIn('login', { email: email.toUpperCase(), password }, '192.0.2.5').expect(429);
  } finally {
    environment.restore();
  }
  await signIn('email-code/verify', { email, code }, '192.0.2.6').expect(400);
  await signIn('email-code/request', { email: password }, '192.0.2.6').expect(400);
  await signIn('login', { email: 'admin@example.com', password: 'AdminPass123!' }, '192.0.2.7').expect(200);
  await waitForLogCount(8);

  const { body } = await readLog().expect('Cache-Control', 'no-store').expect(200);
  const { entries, signals } = body.data;
  expect(entries).toHaveLength(8);
  expect(entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ method: 'password', outcome: 'invalid_credentials', ip: '192.0.2.5' }),
    expect.objectContaining({ method: 'password', outcome: 'rate_limited', maskedEmail: 's***@e***' }),
    expect.objectContaining({ method: 'email_code', outcome: 'rejected', ip: '192.0.2.6' }),
    expect.objectContaining({ method: 'email_code_request', maskedEmail: null, emailReference: null }),
  ]));
  const { emailReference } = entries.find(({ method }) => method === 'email_code');
  expect(emailReference).toMatch(/^[a-f0-9]{8}$/);
  expect(signals.byEmail).toEqual([{ maskedEmail: 's***@e***', emailReference, attempts: 7 }]);
  expect(signals.byIp).toEqual([]);
  expect(JSON.stringify(body)).not.toContain('emailFingerprint');

  const stored = JSON.stringify(await FailedSignIn.findAll({ raw: true }));
  for (const secret of [password, code, email.toLowerCase()]) {
    expect(stored).not.toContain(secret);
  }
});

test('flags IPs trying distinct addresses and pages through history inside the retention window', async () => {
  await Promise.all(Array.from({ length: 6 }, (_, index) => recordFailedSignIn({
    email: `person-${index}@example.com`, ip: '192.0.2.8', method: 'password', outcome: 'invalid_credentials',
  })));
  const pastBurst = new Date(Date.now() - 60 * 60 * 1000);
  await FailedSignIn.bulkCreate(Array.from({ length: 45 }, () => ({
    method: 'password', outcome: 'rate_limited', createdAt: pastBurst,
  })));
  await FailedSignIn.create({
    method: 'password', outcome: 'rate_limited', createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
  });
  const first = (await readLog().expect(200)).body.data;
  expect(first.signals.byIp).toEqual([{ ip: '192.0.2.8', attempts: 6, addresses: 6 }]);
  expect(first.entries).toHaveLength(50);
  const second = (await readLog(`?before=${first.nextBefore}`).expect(200)).body.data;
  expect(second.entries).toHaveLength(1);
  expect(second.nextBefore).toBeNull();
  expect(second.entries[0].id).toBeLessThan(first.nextBefore);
});

test('limits log access to admins and validates the history cursor', async () => {
  const adminSystem = getVisibleAdminNavSections('admin').find(({ label }) => label === 'System');
  expect(adminSystem.items.some(({ href }) => href === '/admin/failed-sign-ins')).toBe(true);
  expect(getVisibleAdminNavSections('moderator').flatMap(({ items }) => items.map(({ href }) => href)))
    .not.toContain('/admin/failed-sign-ins');
  await request(app).get(path).expect(401);
  await request(app).get(path).set('Authorization', `Bearer ${moderatorToken}`).expect(403);
  await readLog('?before=0').expect(400);
  await readLog('?before=8&before=9').expect(400);
});
