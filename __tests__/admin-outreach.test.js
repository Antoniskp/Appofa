const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { DataTypes } = require('sequelize');
const { User, Organization, sequelize } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');
const migration = require('../src/migrations/20261216000000-create-outreach-records');

const app = express();
app.use(express.json());
app.use('/api/admin', require('../src/routes/adminRoutes'));
const url = '/api/admin/outreach';
let admin;
async function headers(role) {
  const user = await User.create({ username: 'outreach_' + role, role });
  const token = jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET);
  const csrf = 'outreach-test-' + user.id;
  storeCsrfToken(csrf, user.id);
  return { Cookie: 'auth_token=' + token + '; csrf_token=' + csrf, 'x-csrf-token': csrf };
}
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const query = sequelize.getQueryInterface();
  await migration.down(query);
  await migration.up(query, DataTypes);
  admin = await headers('admin');
});
afterAll(() => sequelize.close());

test('only admins can look up public contacts and mutations require CSRF', async () => {
  const moderator = await headers('moderator');
  await request(app).get(url).set(moderator).expect(403);
  await request(app).post(url).set({ Cookie: admin.Cookie }).send({}).expect(403);
  const creator = await User.findOne({ where: { role: 'admin' } });
  await Organization.create({ createdByUserId: creator.id, name: 'Example party', slug: 'example-party', type: 'party', contactEmail: 'office@example.org' });
  await User.create({ username: 'private_account', firstNameNative: 'Example', email: 'private@example.org' });
  const result = await request(app).get(url + '/directory?q=Example').set(admin).expect(200);
  expect(result.body.data).toEqual([{ name: 'Example party', category: 'party', email: 'office@example.org' }]);
});

test('manual history requires an approved snapshot and survives edits and contact deletion', async () => {
  const contact = { kind: 'contact', category: 'party', name: 'Example', email: 'office@example.org' };
  const create = data => request(app).post(url).set(admin).send(data);
  const saved = (await create(contact).expect(200)).body.data;
  const draft = { ...contact, kind: 'draft', contactId: saved.id, subject: 'Demo', body: 'Hello', language: 'el', status: 'draft' };
  await create({ ...draft, status: 'sent' }).expect(400);
  await create({ ...draft, followUp: '2027-02-30' }).expect(400);
  await create({ ...draft, kind: 'template' }).expect(200);
  const templates = (await request(app).get(url + '?templates=1').set(admin).expect(200)).body.data;
  expect(templates).toHaveLength(1);
  expect(templates[0].email).toBeNull();
  const first = (await create(draft).expect(200)).body.data;
  const update = data => request(app).put(url + '/' + first.id).set(admin).send(data);
  const ready = (await update({ ...first, status: 'ready' }).expect(200)).body.data;
  await update(first).expect(409);
  await update({ ...ready, body: 'changed', status: 'sent' }).expect(400);
  const sent = (await update({ ...ready, status: 'sent' }).expect(200)).body.data;
  expect(sent.sentAt).toBeTruthy();
  await request(app).delete(url + '/' + saved.id).set(admin).send({ version: saved.version }).expect(200);
  const reply = (await update({ ...sent, body: 'changed', status: 'replied', followUp: '2027-01-15' }).expect(200)).body.data;
  expect(reply).toMatchObject({ contactId: null, body: 'Hello', status: 'replied', followUp: '2027-01-15' });
});
