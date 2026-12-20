const express = require('express');
const request = require('supertest');
const { DataTypes } = require('sequelize');
const db = require('../src/config/database');
const Membership = require('../src/models/BorrowerMembership');
const migration = require('../src/migrations/20261220000000-create-borrower-memberships');
const { storeCsrfToken } = require('../src/utils/csrf');

jest.mock('../src/services/sessionService', () => ({
  resolveSession: req => req.headers.member ? { id: Number(req.headers.member) } : null,
}));

const app = express();
app.use(express.json());
app.use('/groups', require('../src/routes/borrowerRoutes'));
const query = db.getQueryInterface();
const headers = { member: '1', Cookie: 'csrf_token=test', 'x-csrf-token': 'test' };
const report = { priority: 'petition', band: 0 };

beforeAll(async () => {
  await query.createTable('Users', { id: { type: DataTypes.INTEGER, primaryKey: true } });
  await query.bulkInsert('Users', [1,2,3,4,5,6].map(id => ({ id })));
  await migration.up(query, DataTypes);
  storeCsrfToken('test', 1);
});
afterAll(async () => {
  await migration.down(query);
  await db.close();
});

test('rejects unauthenticated, forged and out-of-range registrations', async () => {
  const put = () => request(app).put('/groups/doValue');
  await put().send(report).expect(401);
  await put().set('member', '1').send(report).expect(403);
  for (const invalid of [{ userId: 2 }, { band: 4 }, { priority: 'other' }, { amount: 80000 }]) {
    await put().set(headers).send({ ...report, ...invalid }).expect(400);
  }
  expect(await Membership.count()).toBe(0);
});

test('suppresses small counts, scopes choices to the owner, updates and removes them', async () => {
  const put = values => request(app).put('/groups/doValue').set(headers).send(values).expect(200);
  const own = await put(report);
  expect(own.body.summary[0].membership).toEqual({ servicer: 'doValue', ...report });
  expect(own.body.summary[0].members).toBeNull();
  await Membership.bulkCreate([2,3,4,5].map(userId => ({ userId, servicer: 'doValue', ...report })));
  const other = await request(app).get('/groups').set('member','6').expect('Cache-Control', /no-store/);
  expect(other.body.summary[0]).toEqual({
    servicer: 'doValue', members: 5, membership: null,
    votes: [null, null, 5], reports: [5, null, null, null],
  });
  const changed = await put({ priority: null, band: 1 });
  expect(changed.body.summary[0].reports).toEqual([null, null, null, null]);
  expect(changed.body.summary[0].votes).toEqual([null, null, null]);
  expect(await Membership.count()).toBe(5);
  await request(app).delete('/groups/doValue').set(headers).expect(200);
  expect(await Membership.count()).toBe(4);
  const guest = await request(app).get('/groups').expect(200);
  expect(guest.body.summary[0].members).toBeNull();
  expect(guest.body.summary[0].membership).toBeNull();
});
