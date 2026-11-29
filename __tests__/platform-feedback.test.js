const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { randomUUID } = require('node:crypto');
const { sequelize, User } = require('../src/models');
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
  author = await User.create({ username: 'feedback_author' });
  member = await User.create({ username: 'feedback_member' });
  admin = await User.create({ username: 'feedback_admin', role: 'admin' });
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
