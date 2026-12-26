const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { sequelize, User } = require('../src/models');
const { PlatformFeedbackVote } = require('../src/models/PlatformFeedback');
const { DataTypes } = require('sequelize');
const feedbackRoutes = require('../src/routes/platformFeedbackRoutes');
const migration = require('../src/migrations/20261129000001-create-platform-feedback');
const { storeCsrfToken } = require('../src/utils/csrf');

const app = express();
app.use(express.json());
app.use('/api/feedback', feedbackRoutes);

let author, member, admin;

function auth(user, csrf = true) {
  const token = jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET);
  const headers = { Cookie: 'auth_token=' + token };
  if (csrf) {
    const csrfToken = 'platform-feedback-csrf-' + user.id;
    storeCsrfToken(csrfToken, user.id);
    headers.Cookie += '; csrf_token=' + csrfToken;
    headers['x-csrf-token'] = csrfToken;
  }
  return headers;
}

const newFeedback = overrides => ({
  requestId: randomUUID(), title: 'Map freezes', details: '', type: 'bug', isPrivate: false, ...overrides,
});
const submit = (fields, headers = auth(author)) => request(app).post('/api/feedback').set(headers).send(fields);
const review = (id, fields, user = admin) => request(app).patch('/api/feedback/' + id + '/review').set(auth(user)).send(fields);
const vote = (id, voted, headers = auth(member)) => request(app).put('/api/feedback/' + id + '/vote').set(headers).send({ voted });

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const query = sequelize.getQueryInterface();
  await migration.down(query, DataTypes);
  await migration.up(query, DataTypes);
  author = await User.create({ emailVerified: true, username: 'feedback_author' });
  member = await User.create({ emailVerified: true, username: 'feedback_member' });
  admin = await User.create({ emailVerified: true, username: 'feedback_admin', role: 'admin' });
});

afterAll(async () => { await sequelize.close(); });

test('keeps submissions in the author and admin views until public approval', async () => {
  await submit(newFeedback(), {}).expect(401);
  await submit(newFeedback(), auth(author, false)).expect(403);
  await submit(newFeedback({ title: '   ' })).expect(400);
  await submit(newFeedback({ sourcePath: '/polls?token=private' })).expect(400);

  const fields = newFeedback({ sourcePath: '/polls/2' });
  const { body: { item } } = await submit(fields).expect(201);
  const { body: { item: privateIdea } } = await submit(newFeedback({ type: 'idea', title: 'Private idea', isPrivate: true })).expect(201);
  await submit(fields).expect(200).expect(response => expect(response.body.item.id).toBe(item.id));
  await request(app).get('/api/feedback').expect(200, { items: [], hasMore: false });
  await request(app).get('/api/feedback/mine').set(auth(member)).expect(200, { items: [], hasMore: false });
  await request(app).get('/api/feedback/mine').set(auth(author)).expect(200).expect(response => {
    expect(response.body.items.map(entry => entry.id)).toEqual([privateIdea.id, item.id]);
    expect(response.body.items[1].sourcePath).toBe('/polls/2');
  });
  await request(app).get('/api/feedback/review').set(auth(member)).expect(403);
  await request(app).get('/api/feedback/review?status=pending').set(auth(admin)).expect(200).expect(response => {
    expect(response.body.items.map(entry => entry.id)).toEqual([privateIdea.id, item.id]);
  });
  await review(item.id, { status: 'planned', published: true }, member).expect(403);
  await review(privateIdea.id, { status: 'planned', published: true }).expect(400);
  await review(item.id, { status: 'pending', published: true }).expect(400);
  await review(item.id, { status: 'planned', published: true }).expect(200);
  await request(app).get('/api/feedback?type=bug&sort=top').expect(200).expect(response => {
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body.items).toEqual([{
      id: item.id, title: item.title, details: '', type: 'bug', status: 'planned',
      voteCount: 0, voted: false, createdAt: item.createdAt,
    }]);
  });
});

test('counts one vote per member, supports withdrawal and blocks votes after unpublishing', async () => {
  const { body: { item } } = await submit(newFeedback({ type: 'improvement' })).expect(201);
  await vote(item.id, true).expect(404);
  await review(item.id, { status: 'reviewing', published: true }).expect(200);
  await vote(item.id, true, {}).expect(401);
  await vote(item.id, true, auth(member, false)).expect(403);
  await vote(item.id, true).expect(200, { voted: true, voteCount: 1 });
  await vote(item.id, true).expect(200, { voted: true, voteCount: 1 });
  await vote(item.id, true, auth(author)).expect(200, { voted: true, voteCount: 2 });
  await request(app).get('/api/feedback?sort=top').set(auth(member)).expect(200).expect(response => {
    expect(response.body.items[0]).toMatchObject({ id: item.id, voted: true, voteCount: 2 });
  });
  await vote(item.id, false).expect(200, { voted: false, voteCount: 1 });
  await review(item.id, { status: 'closed', published: false }).expect(200);
  await vote(item.id, true).expect(404);
  await request(app).get('/api/feedback?type=improvement').expect(200, { items: [], hasMore: false });
});

test('groups review statuses on the admin list and still accepts exact status filters', async () => {
  const entries = {};
  for (const status of ['reviewing', 'planned', 'shipped', 'closed']) {
    const { body: { item } } = await submit(newFeedback({ type: 'idea' })).expect(201);
    await review(item.id, { status, published: true }).expect(200);
    entries[status] = item.id;
  }
  const idsFor = async status => {
    const { body } = await request(app).get('/api/feedback/review')
      .query({ status, type: 'idea', sort: 'oldest' }).set(auth(admin)).expect(200);
    return body.items.map(item => item.id);
  };
  expect(await idsFor('progress')).toEqual([entries.reviewing, entries.planned]);
  expect(await idsFor('resolved')).toEqual([entries.shipped, entries.closed]);
  expect(await idsFor('planned')).toEqual([entries.planned]);
  await request(app).get('/api/feedback?status=progress').expect(400);
  await request(app).get('/api/feedback/mine?status=resolved').set(auth(author)).expect(400);
});

test('only admins with CSRF protection can delete feedback and its votes', async () => {
  const { body: { item } } = await submit(newFeedback({ type: 'improvement' })).expect(201);
  await review(item.id, { status: 'planned', published: true }).expect(200);
  await vote(item.id, true).expect(200);
  const remove = (headers = {}) => request(app).delete('/api/feedback/' + item.id).set(headers);

  await remove().expect(401);
  await remove(auth(author)).expect(403);
  await remove(auth(admin, false)).expect(403);
  expect(await PlatformFeedbackVote.count({ where: { feedbackId: item.id } })).toBe(1);
  await remove(auth(admin)).expect(204);
  await remove(auth(admin)).expect(204);
  expect(await PlatformFeedbackVote.count({ where: { feedbackId: item.id } })).toBe(0);
  await vote(item.id, true).expect(404);
  await review(item.id, { status: 'closed', published: false }).expect(404);

  for (const [view, headers] of [['', {}], ['/mine', auth(author)], ['/review', auth(admin)]]) {
    const { body } = await request(app).get('/api/feedback' + view).set(headers).expect(200);
    expect(body.items.map(row => row.id)).not.toContain(item.id);
  }
});
