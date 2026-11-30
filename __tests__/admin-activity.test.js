const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { DataTypes } = require('sequelize');
const { AdminActivity, User, sequelize } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');
const migration = require('../src/migrations/20261130000001-create-admin-activity');

const app = express();
app.use(express.json());
app.use('/api/admin', require('../src/routes/adminRoutes'));
app.use('/api/auth', require('../src/routes/authRoutes'));

function headers(user) {
  const token = jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET);
  const csrf = 'admin-activity-test-' + user.id;
  storeCsrfToken(csrf, user.id);
  return { Cookie: 'auth_token=' + token + '; csrf_token=' + csrf, 'x-csrf-token': csrf };
}

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const query = sequelize.getQueryInterface();
  await migration.down(query);
  await migration.up(query, DataTypes);
});

afterAll(() => sequelize.close());

test('logs genuine role and voting changes and lets only admins search the log', async () => {
  const admin = await User.create({ username: 'audit_admin', role: 'admin' });
  const target = await User.create({ username: 'audit_member', role: 'viewer' });
  const votingUrl = '/api/admin/users/' + target.id + '/poll-voting';
  const roleUrl = '/api/auth/users/' + target.id + '/role';
  await request(app).put(votingUrl).set(headers(target)).send({ blocked: true }).expect(403);
  await request(app).put(votingUrl).set(headers(admin)).send({ blocked: true }).expect(200);
  await request(app).put(votingUrl).set(headers(admin)).send({ blocked: true }).expect(200);
  await request(app).put(roleUrl).set(headers(admin)).send({ role: 'editor' }).expect(200);
  await request(app).put(roleUrl).set(headers(admin)).send({ role: 'editor' }).expect(200);
  expect(await AdminActivity.count()).toBe(2);
  await request(app).get('/api/admin/activity').set(headers(target)).expect(403);
  const response = await request(app).get('/api/admin/activity').query({ action: 'role_changed', q: 'AUDIT_ADMIN' }).set(headers(admin)).expect(200);
  expect(response.body.data.pagination.total).toBe(1);
  expect(response.body.data.items[0]).toMatchObject({ actorId: admin.id, targetId: target.id, details: { previousRole: 'viewer', role: 'editor' } });
});
