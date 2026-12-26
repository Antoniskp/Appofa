const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { sequelize, User, PersonVote, Article } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');
const app = express();
app.use(express.json(), require('../src/routes/competitionRoutes'));

let admin, reader, a, b;
function headers(user) {
  const csrf = 'competition-csrf-' + user.id;
  storeCsrfToken(csrf, user.id);
  return {
    Authorization: 'Bearer ' + jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET),
    Cookie: 'csrf_token=' + csrf, 'x-csrf-token': csrf,
  };
}
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const migration = require('../src/migrations/20261223000003-person-competitions');
  await migration.down(sequelize.getQueryInterface());
  await migration.up(sequelize.getQueryInterface(), require('sequelize'));
  [admin, reader, a, b] = await Promise.all(['admin', 'reader', 'Alice', 'Bob'].map(username =>
    User.create({ emailVerified: true, username, email: username + '@example.test', password: 'Password123!', isVerified: true,
      role: username === 'admin' ? 'admin' : 'viewer', firstNameNative: username,
      slug: username, claimStatus: 'unclaimed', profileVisibility: username === 'reader' ? 'hidden' : 'public' })));
});
afterAll(() => sequelize.close());

test('independent picks, changeable votes, public profiles only', async () => {
  const { round } = (await request(app).get('/day').expect(200)).body;
  const put = (path, user, personId) => request(app).put(path).set(headers(user)).send({ round, personId });
  await put('/day/pick', reader, a.id).expect(403);
  await put('/day/pick', admin, a.id).expect(200);
  await put('/day/vote', reader, reader.id).expect(400);
  await put('/day/vote', reader, a.id).expect(200);
  await put('/day/vote', reader, b.id).expect(200);
  await put('/day/vote', admin, b.id).expect(200);
  const day = (await request(app).get('/day').set(headers(reader)).expect(200)).body;
  expect(day).toMatchObject({ totalVotes: 2, totalCandidates: 1 });
  expect(day.pick.id).toBe(a.id);
  expect(day.vote.id).toBe(b.id);
  expect(day.leaders).toHaveLength(1);
  expect(Number(day.leaders[0].votes)).toBe(2);
  expect((await request(app).get('/day')).body.vote).toBeNull();
  expect((await request(app).get('/search?q=Alice').set(headers(admin)).expect(200)).body.people[0].id).toBe(a.id);
  for (const category of ['month', 'year']) {
    expect((await request(app).get('/' + category)).body).toMatchObject({ pick: null, leaders: [] });
  }
  await request(app).delete('/day/pick').set(headers(admin)).send({ round }).expect(200);
  expect((await request(app).get('/day/pick')).body.pick).toBeNull();
  expect((await request(app).get('/highlights')).body).toMatchObject({
    pick: null, leaders: { day: { person: { id: b.id }, votes: 2, tied: false }, month: null, year: null },
  });
});

test('user search, picks and votes respect the viewer’s access', async () => {
  const user = await User.create({
    emailVerified: true,
    username: 'riverbank', email: 'river@example.test', password: 'Password123!',
    firstNameNative: 'Alex', lastNameNative: 'Smith',
  });
  const search = async q => (await request(app).get('/search').query({ q }).set(headers(reader)).expect(200)).body.people;
  await request(app).get('/search').expect(401);
  for (const q of ['', ' ', '@', 'A']) {
    await request(app).get('/search').query({ q }).set(headers(reader)).expect(400);
  }
  expect((await search('Al')).map(row => row.id)).toEqual(expect.arrayContaining([a.id, user.id]));
  for (const q of ['river', '@riverbank', 'Alex Smith']) {
    expect(await search(q)).toMatchObject([{ id: user.id, username: 'riverbank' }]);
  }
  const read = async () => (await request(app).get('/year').set(headers(reader)).expect(200)).body;
  const { round } = await read();
  const save = (path, actor) => request(app).put('/year/' + path).set(headers(actor)).send({ round, personId: user.id });
  await save('pick', admin).expect(200);
  await save('vote', reader).expect(200);
  const profile = { username: 'riverbank' };
  expect(await read()).toMatchObject({ pick: profile, vote: profile, leaders: [{ person: profile }] });
  expect((await request(app).get('/year')).body).toMatchObject({ pick: null, leaders: [], totalVotes: 0, totalCandidates: 0 });
  expect((await request(app).get('/year/pick')).body.pick).toBeNull();
  expect((await request(app).get('/highlights')).body.leaders.year).toBeNull();
  expect((await request(app).get('/highlights').set(headers(reader))).body.leaders.year).toMatchObject({ person: profile, votes: 1 });
  const memberPick = await request(app).get('/year/pick').set(headers(reader)).expect('Cache-Control', 'private, no-store');
  expect(memberPick.body.pick).toMatchObject(profile);
  expect(memberPick.body.pick).not.toHaveProperty('email');
  await user.update({ profileVisibility: 'public' });
  expect((await request(app).get('/year')).body).toMatchObject({ pick: profile, leaders: [{ person: profile }] });
  await user.update({ profileVisibility: 'hidden' });
  expect(await search('river')).toEqual([]);
  expect((await request(app).get('/search?q=river').set(headers(admin))).body.people).toEqual([]);
  expect((await request(app).get('/year/pick').set(headers(admin))).body.pick).toBeNull();
  expect((await request(app).get('/year')).body).toMatchObject({ pick: null, leaders: [], totalVotes: 0, totalCandidates: 0 });
  await save('pick', admin).expect(400);
  await save('vote', reader).expect(400);
  expect(await read()).toMatchObject({ pick: null, vote: null, leaders: [] });
});

test('Athens midnight starts fresh calendar periods and rejects stale votes', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'performance'] });
  try {
    jest.setSystemTime(new Date('2030-12-31T21:59:59Z'));
    for (const type of ['day', 'month', 'year']) {
      expect((await request(app).get('/' + type)).body.closesAt).toBe(Date.parse('2030-12-31T22:00:00Z'));
    }
    const round = '2030-12-31';
    await request(app).put('/day/vote').set(headers(reader)).send({ round, personId: a.id }).expect(200);
    jest.setSystemTime(new Date('2030-12-31T22:00:00Z'));
    for (const [type, key] of Object.entries({ day: '2031-01-01', month: '2031-01', year: '2031' })) {
      expect((await request(app).get('/' + type)).body).toMatchObject({ round: key, leaders: [] });
    }
    await request(app).put('/day/vote').set(headers(reader)).send({ round, personId: a.id }).expect(409);
    expect(await PersonVote.count({ where: { round } })).toBe(1);
  } finally { jest.useRealTimers(); }
});

test('only public people linked to approved recent news are suggested from news', async () => {
  const article = await Article.create({ title: 'Recent news', status: 'published', type: 'news',
    authorId: admin.id, publishedAt: new Date() });
  await article.setLinkedPeople([b.id, reader.id]);
  const suggestions = async () => (await request(app).get('/month').set(headers(reader)).expect(200)).body.suggestions.map(p => p.id);
  expect(await suggestions()).not.toContain(b.id);
  await article.update({ newsApprovedAt: new Date() });
  expect(await suggestions()).toContain(b.id);
  expect(await suggestions()).not.toContain(reader.id);
});

test('participation includes eligible votes beyond the first ten', async () => {
  const { round } = (await request(app).get('/month')).body;
  const users = await User.bulkCreate(Array.from({ length: 11 }, (_, i) => ({
    username: 'nominee' + i, email: 'nominee' + i + '@example.test', password: 'Password123!', profileVisibility: 'public',
  })));
  await PersonVote.bulkCreate(users.map(({ id }) => ({ voterId: id, personId: id, round })));
  const { body } = await request(app).get('/month').expect(200);
  expect(body.leaders).toHaveLength(10);
  expect((await request(app).get('/highlights')).body.leaders.month).toEqual({ ...body.leaders[0], tied: true });
  expect(body).toMatchObject({ totalVotes: 11, totalCandidates: 11 });
});
