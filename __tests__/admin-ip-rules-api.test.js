const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { Sequelize, DataTypes } = require('sequelize');
const { sequelize, User, IpAccessRule } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');
const { errorHandler } = require('../src/middleware/errorHandler');
const ipAccessService = require('../src/services/ipAccessService');
const migration = require('../src/migrations/20261226162510-ip-access-rule-expiry-and-throttle');

const app = express();
app.set('trust proxy', 'loopback');
app.use(express.json());
app.use('/api/admin', require('../src/routes/adminRoutes'));
app.use(errorHandler);

function headers(user, ip = '203.0.113.11') {
  const token = jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET);
  const csrf = 'ip-admin-test-' + user.id;
  storeCsrfToken(csrf, user.id);
  return { Cookie: 'auth_token=' + token + '; csrf_token=' + csrf, 'x-csrf-token': csrf, 'x-forwarded-for': ip };
}

beforeAll(async () => { await sequelize.sync({ force: true }); });
afterAll(() => sequelize.close());

test('admin API adds, checks, lists, and deletes canonical temporary CIDR rules; refuses self-lockout and unauthorized changes', async () => {
  const admin = await User.create({ username: 'ip_admin', role: 'admin' });
  const viewer = await User.create({ username: 'ip_viewer', role: 'viewer' });
  const body = { ip: '222.141.5.73/24', type: 'blacklist', rateLimitPerMinute: 20, durationHours: 24 };
  await request(app).post('/api/admin/ip-rules').set(headers(viewer)).send(body).expect(403);
  await request(app).post('/api/admin/ip-rules').set(headers(admin, '222.141.5.78')).send(body).expect(400);
  const saved = await request(app).post('/api/admin/ip-rules').set(headers(admin)).send(body).expect(201);
  expect(saved.body.data).toMatchObject({ ip: '222.141.5.0/24', type: 'blacklist', rateLimitPerMinute: 20 });
  expect(new Date(saved.body.data.expiresAt).getTime()).toBeGreaterThan(Date.now());
  const check = (ip) => request(app).post('/api/admin/ip-rules/check').set(headers(admin)).send({ ip });
  expect((await check('222.141.5.43')).body.status).toBe('throttle');
  expect((await check('222.141.6.1')).body.status).toBe('none');
  expect((await request(app).get('/api/admin/ip-rules').set(headers(admin))).body.data).toEqual([
    expect.objectContaining({ ip: '222.141.5.0/24', rateLimitPerMinute: 20 }),
  ]);
  await IpAccessRule.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { ip: '222.141.5.0/24' } });
  ipAccessService.invalidateCache();
  expect((await check('222.141.5.43')).body.status).toBe('none');
  await request(app).delete('/api/admin/ip-rules/' + encodeURIComponent('222.141.5.0/24')).set(headers(admin)).expect(200);
  expect(await IpAccessRule.count()).toBe(0);
});

test('migration adds both fields and rollback preserves legacy permanent rules', async () => {
  // A separate in-memory database verifies migration behavior without modifying the developer database.
  const isolated = new Sequelize('sqlite::memory:', { logging: false });
  try {
    const query = isolated.getQueryInterface();
    await query.createTable('IpAccessRules', {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      ip: { type: DataTypes.STRING(45), unique: true, allowNull: false },
      type: { type: DataTypes.STRING, allowNull: false },
    });
    await query.bulkInsert('IpAccessRules', [{ ip: '192.0.2.1', type: 'blacklist' }]);
    await migration.up(query, DataTypes);
    expect(await query.describeTable('IpAccessRules')).toHaveProperty('expiresAt');
    expect(await query.describeTable('IpAccessRules')).toHaveProperty('rateLimitPerMinute');
    await query.bulkInsert('IpAccessRules', [{ ip: '222.141.5.0/24', type: 'blacklist', expiresAt: new Date(Date.now() + 7200000), rateLimitPerMinute: 20 }]);
    await migration.down(query);
    const cols = await query.describeTable('IpAccessRules');
    expect(cols).not.toHaveProperty('expiresAt');
    expect(cols).not.toHaveProperty('rateLimitPerMinute');
    const [rows] = await isolated.query('SELECT ip FROM IpAccessRules');
    expect(rows).toEqual([{ ip: '192.0.2.1' }]);
  } finally { await isolated.close(); }
});
