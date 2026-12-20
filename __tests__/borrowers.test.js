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

function expectPaused(summary) {
  expect(summary).toHaveLength(4);
  for (const row of summary) {
    expect(row.members).toBeNull();
    expect(row.votes).toEqual([null, null, null]);
    expect(row.reports).toEqual([null, null, null, null]);
  }
}

test('withholds all shared counts for guests and members, including after saves and deletes', async () => {
  const put = values => request(app).put('/groups/doValue').set(headers).send(values).expect(200);
  const own = await put(report);
  expectPaused(own.body.summary);
  expect(own.body.summary[0].membership).toEqual({ servicer: 'doValue', ...report });
  await Membership.bulkCreate([2, 3, 4, 5, 6].map(userId => ({ userId, servicer: 'doValue', ...report })));

  const guest = await request(app).get('/groups').expect(200).expect('Cache-Control', /no-store/);
  expectPaused(guest.body.summary);
  expect(guest.body.summary.every(row => row.membership === null)).toBe(true);
  const member = await request(app).get('/groups').set('member', '1').expect(200);
  expectPaused(member.body.summary);
  expect(member.body.summary[0].membership).toEqual({ servicer: 'doValue', ...report });

  const replacement = { priority: null, band: 1 };
  const changed = await put(replacement);
  expectPaused(changed.body.summary);
  expect(changed.body.summary[0].membership).toEqual({ servicer: 'doValue', ...replacement });
  expect(await Membership.count()).toBe(6);
  const other = await request(app).get('/groups').set('member', '6').expect(200);
  expectPaused(other.body.summary);
  expect(other.body.summary[0].membership).toEqual({ servicer: 'doValue', ...report });

  const removed = await request(app).delete('/groups/doValue').set(headers).expect(200);
  expectPaused(removed.body.summary);
  expect(removed.body.summary[0].membership).toBeNull();
  expect(await Membership.count()).toBe(5);
  const after = await request(app).get('/groups').expect(200);
  expect(after.body.summary).toEqual(guest.body.summary);
});
