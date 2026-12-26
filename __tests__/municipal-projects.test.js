const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { sequelize, User, Location, UserLocationRole, MunicipalProject, ProjectUpdate } = require('../src/models');
const routes = require('../src/routes/locationRoutes');
const { storeCsrfToken } = require('../src/utils/csrf');

const app = express();
app.use(express.json());
app.use('/api/locations', routes);
let author, outsider, moderator, admin, parent, town, other;

const headers = user => {
  const csrf = `project-csrf-${user.id}`;
  storeCsrfToken(csrf, user.id);
  return { Authorization: `Bearer ${jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET)}`, Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
};
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const migration = require('../src/migrations/20261223000002-municipal-projects');
  const query = sequelize.getQueryInterface();
  await migration.down(query);
  await migration.up(query, require('sequelize'));
  parent = await Location.create({ name: 'Parent', slug: 'parent', type: 'country' });
  town = await Location.create({ name: 'Town', slug: 'town', type: 'municipality', parent_id: parent.id });
  other = await Location.create({ name: 'Other', slug: 'other', type: 'country' });
  for (const [name, role] of [['author', 'viewer'], ['outsider', 'moderator'], ['moderator', 'moderator'], ['admin', 'admin']]) {
    const user = await User.create({ emailVerified: true, username: name, email: `${name}@example.test`, password: 'Password123!', role, isVerified: true, homeLocationId: town.id });
    if (name === 'author') author = user;
    if (name === 'outsider') outsider = user;
    if (name === 'moderator') moderator = user;
    if (name === 'admin') admin = user;
  }
  await UserLocationRole.create({ userId: moderator.id, locationId: parent.id, roleKey: 'moderator' });
  await UserLocationRole.create({ userId: outsider.id, locationId: other.id, roleKey: 'moderator' });
});

afterAll(() => sequelize.close());

const base = () => '/api/locations/' + town.id + '/projects';
const payload = {
  title: 'Water', kind: 'project', category: 'water', status: 'study', authority: 'Town',
  source: 'News', url: 'https://example.org/article', evidence: 'reported', date: '2026-12-22',
  milestone: 'Submit', target: '2027-02', budget: 19000000, note: 'Study ready', isPublished: true,
};
const create = (user, fields = {}) => request(app).post(base()).set(headers(user)).send({ ...payload, ...fields });

test('requires CSRF and a local staff assignment, rejects non-municipalities', async () => {
  await request(app).post(base()).send(payload).expect(401);
  const auth = headers(admin);
  delete auth['x-csrf-token'];
  await request(app).post(base()).set(auth).send(payload).expect(403);
  await create(author).expect(403);
  await create(outsider).expect(403);
  await request(app).post('/api/locations/parent/projects').set(headers(admin)).send(payload).expect(404);
});

test('rejects invalid sources, amounts, stages and dates', async () => {
  for (const fields of [{ url: 'javascript:alert(1)' }, { approved: -1 }, { status: 'x' }, { date: '2026-02-29' }, { target: '2027-13' }]) {
    await create(admin, fields).expect(400);
  }
});

test('drafts stay private, publication appends sourced revisions and stale edits fail', async () => {
  const { body: { project } } = await create(moderator, { isPublished: false, note: 'private' }).expect(201);
  const path = base() + '/' + project.id;
  await request(app).get(path).expect(404);
  await request(app).get(path).set(headers(outsider)).expect(404);
  expect((await request(app).get(base())).body.projects).toEqual([]);
  expect((await request(app).get(path).set(headers(admin))).body.canManage).toBe(true);
  const update = fields => request(app).put(path).set(headers(moderator)).send({ ...payload, ...fields });
  await update({ revision: 1 }).expect(200);
  await update({ revision: 1 }).expect(409);
  await update({ revision: 2, status: 'funded', approved: 100, target: '2028', evidence: 'official' }).expect(200);
  const { body } = await request(app).get('/api/locations/town/projects/' + project.id).expect(200);
  expect(body.history.map(h => h.snapshot.target)).toEqual(['2028', '2027-02']);
  expect(body.history[1].snapshot.approved).toBeNull();
  expect(body.history[0].authorId).toBeUndefined();
  expect(body.project.current.approved).toBe(100);
  await other.update({ type: 'municipality' });
  const wrong = '/api/locations/other/projects/' + project.id;
  await request(app).get(wrong).expect(404);
  await request(app).put(wrong).set(headers(admin)).send({ ...payload, revision: 3 }).expect(404);
  await update({ revision: 3, isPublished: false }).expect(200);
  await request(app).get(path).expect(404);
  expect(await ProjectUpdate.count()).toBe(2);
  expect(await MunicipalProject.count()).toBe(1);
});
