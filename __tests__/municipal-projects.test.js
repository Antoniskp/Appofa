const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { sequelize, User, Location, UserLocationRole, MunicipalProject, ProjectUpdate } = require('../src/models');
const routes = require('../src/routes/locationRoutes');
const { storeCsrfToken } = require('../src/utils/csrf');

const app = express();
app.use(express.json());
app.use('/api/locations', routes);
app.use('/api/comments', require('../src/routes/commentRoutes'));
app.use('/api/reports', require('../src/routes/reportRoutes'));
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
  const participation = require('../src/migrations/20261226000001-project-participation');
  await participation.down(query);
  await migration.down(query);
  await migration.up(query, require('sequelize'));
  await participation.up(query, require('sequelize'));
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

test('study links require titled HTTPS documents and valid types', async () => {
  const study = { title: 'Map', type: 'map', url: 'https://example.org/plan.pdf#page=24' };
  for (const studies of [null, {}, [null], Array(31).fill(study), [{ ...study, title: ' ' }],
    [{ ...study, type: 'file' }], [{ ...study, description: 'a'.repeat(601) }],
    ...['http://example.org', 'https://user:pass@example.org', 'javascript:alert(1)', 'data:text/plain,abc', '/file.pdf']
      .map(url => [{ ...study, url }])]) {
    await create(moderator, { studies }).expect(400);
  }
});

test('requires CSRF and a local staff assignment, rejects unsupported location types', async () => {
  await request(app).post(base()).send(payload).expect(401);
  const auth = headers(admin);
  delete auth['x-csrf-token'];
  await request(app).post(base()).set(auth).send(payload).expect(403);
  await create(author).expect(403);
  await create(outsider).expect(403);
  for (const type of ['prefecture', 'electoral_district']) {
    const location = await Location.create({ name: type, slug: type, type, parent_id: parent.id });
    await request(app).post('/api/locations/' + location.id + '/projects').set(headers(admin)).send(payload).expect(404);
  }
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
  const parentPath = '/api/locations/parent/projects';
  expect((await request(app).get(parentPath).set(headers(admin)).expect(200)).body.projects).toEqual([]);
  const update = fields => request(app).put(path).set(headers(moderator)).send({ ...payload, ...fields });
  const studies = [24, 88].map(page => ({
    title: 'Page ' + page, type: 'map', url: 'https://example.org/study.pdf#page=' + page, source: 'City', description: '',
  }));
  await update({ revision: 1, studies }).expect(200);
  const aggregate = (await request(app).get(parentPath).expect(200)).body;
  expect(aggregate.canManage).toBe(false);
  expect(aggregate.projects).toMatchObject([{ id: project.id, owner: { slug: town.slug } }]);
  expect((await request(app).get(parentPath + '?includeDescendants=false').expect(200)).body.projects).toEqual([]);
  expect((await request(app).get(base() + '?includeDescendants=false').expect(200)).body.projects).toMatchObject([{ id: project.id }]);
  await request(app).get(parentPath + '/' + project.id).expect(404);
  await update({ revision: 1 }).expect(409);
  await update({ revision: 2, status: 'funded', approved: 100, target: '2028', evidence: 'official' }).expect(200);
  const { body } = await request(app).get('/api/locations/town/projects/' + project.id).expect(200);
  expect(body.history.map(h => h.snapshot.target)).toEqual(['2028', '2027-02']);
  expect(body.history[1].snapshot.approved).toBeNull();
  expect(body.project.current.studies).toEqual(studies);
  expect(body.history[1].snapshot.studies).toEqual(studies);
  expect(body.history[0].authorId).toBeUndefined();
  expect(body.project.current.approved).toBe(100);
  await other.update({ type: 'municipality' });
  const wrong = '/api/locations/other/projects/' + project.id;
  await request(app).get(wrong).expect(404);
  await request(app).put(wrong).set(headers(admin)).send({ ...payload, revision: 3 }).expect(404);
  const cleared = await update({ revision: 3, isPublished: false, studies: [] }).expect(200);
  expect(cleared.body.project.current.studies).toEqual([]);
  await request(app).get(path).expect(404);
  expect(await ProjectUpdate.count()).toBe(2);
  expect(await MunicipalProject.count()).toBe(1);
});

test('each voter can independently change or withdraw support and satisfaction', async () => {
  const { body: { project } } = await create(admin).expect(201);
  const url = base() + '/' + project.id;
  const vote = (question, answer, user = author) => request(app).put(url + '/vote').set(headers(user)).send({ question, answer });
  await request(app).put(url + '/vote').send({}).expect(401);
  await vote('unknown', 'positive').expect(400);
  await vote('support', 'yes').expect(400);
  await vote('support', 'positive').expect(200);
  await vote('support', 'positive').expect(200);
  await vote('execution', 'negative').expect(200);
  await vote('support', 'neutral', outsider).expect(200);
  const list = () => request(app).get(base() + '?includeDescendants=false').expect(200);
  expect((await list()).body.projects.find(item => item.id === project.id).supportScore).toBe(1);
  const updated = await vote('support', 'negative').expect(200);
  expect((await list()).body.projects.find(item => item.id === project.id).supportScore).toBe(-1);
  expect(updated.body.opinions).toEqual({
    support: { positive: 0, neutral: 1, negative: 1, mine: 'negative' },
    execution: { positive: 0, neutral: 0, negative: 1, mine: 'negative' },
  });
  const result = await vote('support', null).expect(200);
  expect(result.body.opinions.support).toMatchObject({ negative: 0, mine: null });
  const guest = await request(app).get(url).expect(200);
  expect(guest.body.opinions.execution).toMatchObject({ negative: 1, mine: null });
  await MunicipalProject.update({ isPublished: false }, { where: { id: project.id } });
  await vote('execution', 'positive', admin).expect(404);
  await request(app).get('/api/comments').query({ entityType: 'project', entityId: project.id }).expect(404);
});

test('project files follow comment visibility and reports link to the project and reply thread', async () => {
  const { body: { project } } = await create(admin).expect(201);
  const thread = { entityType: 'project', entityId: project.id, body: 'Site visit' };
  const upload = () => request(app).post('/api/comments').set(headers(author)).field(thread);
  await upload().attach('files', Buffer.from('fake'), 'bad.jpg').expect(400);
  await upload().attach('files', Buffer.from('%PDF-1.4\n/JavaScript\nstartxref\n1\n%%EOF'), 'bad.pdf').expect(400);
  const sharp = require('sharp');
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'blue' } }).withMetadata().png().toBuffer();
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nstartxref\n9\n%%EOF');
  const response = await upload().attach('files', png, 'site.png').attach('files', pdf, 'plan.pdf').expect(201);
  const { id, attachments } = response.body.data.comment;
  expect(attachments).toEqual([{ type: 'photo' }, { type: 'pdf', name: 'plan.pdf' }]);
  const url = '/api/comments/' + id;
  const photo = await request(app).get(url + '/files/0').expect(200).expect('Content-Type', /image\/webp/);
  expect((await sharp(photo.body).metadata()).exif).toBeUndefined();
  await request(app).get(url + '/files/1').expect(200).expect('Content-Disposition', /attachment/);
  await request(app).post('/api/comments').set(headers(outsider)).send({ ...thread, parentId: id }).expect(201);
  for (const [contentType, contentId] of [['comment', id], ['project', project.id]]) {
    await request(app).post('/api/reports').set(headers(author)).send({ contentType, contentId, category: 'spam' }).expect(201);
    const list = await request(app).get('/api/reports').set(headers(admin)).query({ contentType }).expect(200);
    expect(list.body.data.reports[0].projectUrl).toBe('/locations/' + town.id + '/projects/' + project.id + (contentType === 'comment' ? '#comment-' + id : ''));
  }
  await request(app).patch(url + '/hide').set(headers(admin)).expect(200);
  await request(app).get(url + '/files/0').expect(404);
  await request(app).patch(url + '/unhide').set(headers(admin)).expect(200);
  await request(app).get(url + '/files/0').expect(200);
  await request(app).delete(url).set(headers(author)).expect(200);
  await request(app).get(url + '/files/1').expect(404);
  expect(await require('../src/models').CommentFile.count({ where: { commentId: id } })).toBe(0);
});

test('country projects are admin-owned, public when published, and included in public parent rollups', async () => {
  const europe = await Location.create({ name: 'Europe', slug: 'europe-test', type: 'international' });
  const country = await Location.create({ name: 'Greece', slug: 'greece-test', type: 'country', parent_id: europe.id });
  const municipality = await Location.create({ name: 'City', slug: 'city-test', type: 'municipality', parent_id: country.id });
  await UserLocationRole.create({ userId: moderator.id, locationId: country.id, roleKey: 'moderator' });
  const national = '/api/locations/' + country.slug + '/projects';
  const direct = national + '?includeDescendants=false';
  const local = '/api/locations/' + municipality.slug + '/projects';
  const rollup = '/api/locations/' + europe.slug + '/projects';
  const post = (path, user, fields = {}) => request(app).post(path).set(headers(user)).send({ ...payload, ...fields });

  expect((await request(app).get(direct).set(headers(admin)).expect(200)).body.canManage).toBe(true);
  expect((await request(app).get(direct).set(headers(moderator)).expect(200)).body.canManage).toBe(false);
  await post(national, moderator).expect(403);
  await post(national, outsider).expect(403);
  await post(national, author).expect(403);
  const noCsrf = headers(admin);
  delete noCsrf['x-csrf-token'];
  await request(app).post(national).set(noCsrf).send(payload).expect(403);

  const draft = (await post(national, admin, { title: 'Private national project', isPublished: false }).expect(201)).body.project;
  const path = national + '/' + draft.id;
  const localDraft = (await post(local, moderator, { isPublished: false }).expect(201)).body.project;
  const localPublic = (await post(local, moderator).expect(201)).body.project;
  await request(app).get(path).expect(404);
  await request(app).get(path).set(headers(moderator)).expect(404);
  expect((await request(app).get(path).set(headers(admin)).expect(200)).body.canManage).toBe(true);
  expect((await request(app).get(direct).set(headers(admin)).expect(200)).body.projects.map(p => p.id)).toEqual([draft.id]);
  expect((await request(app).get(direct).expect(200)).body.projects).toEqual([]);
  for (const url of [national, rollup]) {
    const response = (await request(app).get(url).set(headers(admin)).expect(200)).body;
    expect(response.canManage).toBe(false);
    expect(response.projects.map(p => p.id)).toEqual([localPublic.id]);
    expect(response.projects.map(p => p.id)).not.toContain(localDraft.id);
  }

  await request(app).put(path).set(headers(moderator)).send({ ...payload, revision: 1 }).expect(403);
  const published = (await request(app).put(path).set(headers(admin)).send({
    ...payload, authority: 'Ministry', title: 'National water project', revision: 1,
  }).expect(200)).body.project;
  expect(published.revision).toBe(2);
  await request(app).put(path).set(headers(admin)).send({ ...payload, revision: 1 }).expect(409);
  expect((await request(app).get(direct).expect(200)).body.projects.map(p => p.id)).toEqual([draft.id]);
  const detail = (await request(app).get(path).expect(200)).body;
  expect(detail.project.current.title).toBe('National water project');
  expect(detail.history.map(h => h.revision)).toEqual([2]);

  for (const url of [national, rollup]) {
    const response = (await request(app).get(url).expect(200)).body;
    expect(response.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: draft.id, owner: expect.objectContaining({ slug: country.slug }) }),
      expect.objectContaining({ id: localPublic.id, owner: expect.objectContaining({ slug: municipality.slug }) }),
    ]));
    expect(response.projects).toHaveLength(2);
  }
  await request(app).get(local + '/' + draft.id).expect(404);
  await request(app).get(national + '/' + localPublic.id).expect(404);
  await request(app).put(local + '/' + draft.id).set(headers(admin)).send({ ...payload, revision: 2 }).expect(404);
  const voted = await request(app).put(path + '/vote').set(headers(author)).send({ question: 'support', answer: 'positive' }).expect(200);
  expect(voted.body.opinions.support).toMatchObject({ positive: 1, mine: 'positive' });
  await request(app).put(path).set(headers(admin)).send({ ...payload, revision: 2, isPublished: false }).expect(200);
  await request(app).get(path).expect(404);
  await request(app).put(path + '/vote').set(headers(author)).send({ question: 'support', answer: 'positive' }).expect(404);
});

test('international projects are global-admin-only and keep drafts out of public rollups', async () => {
  const globe = await Location.create({ name: 'Earth', slug: 'earth-project-test', type: 'international' });
  const continent = await Location.create({ name: 'Europe', slug: 'europe-project-test', type: 'international', parent_id: globe.id });
  const country = await Location.create({ name: 'Greece', slug: 'greece-project-test', type: 'country', parent_id: continent.id });
  await UserLocationRole.create({ userId: moderator.id, locationId: continent.id, roleKey: 'moderator' });
  const regional = await User.create({ emailVerified: true, username: 'regional-project-test', email: 'regional-project-test@example.test', password: 'Password123!', role: 'regional_admin' });
  const list = '/api/locations/' + continent.id + '/projects';
  const direct = list + '?includeDescendants=false';
  const parentList = '/api/locations/' + globe.slug + '/projects';
  const countryList = '/api/locations/' + country.slug + '/projects';
  const post = (url, user, fields = {}) => request(app).post(url).set(headers(user)).send({ ...payload, ...fields });

  expect((await request(app).get(direct).set(headers(admin)).expect(200)).body.canManage).toBe(true);
  for (const user of [moderator, regional, outsider, author]) {
    expect((await request(app).get(direct).set(headers(user)).expect(200)).body.canManage).toBe(false);
    await post(list, user).expect(403);
  }
  await request(app).post(list).send(payload).expect(401);
  const noCsrf = headers(admin);
  delete noCsrf['x-csrf-token'];
  await request(app).post(list).set(noCsrf).send(payload).expect(403);
  await User.update({ emailVerified: false }, { where: { id: admin.id } });
  try {
    await post(list, admin).expect(403);
  } finally {
    await User.update({ emailVerified: true }, { where: { id: admin.id } });
  }

  const draft = (await post(list, admin, { title: 'Cross-border rail network', isPublished: false }).expect(201)).body.project;
  const descendant = (await post(countryList, admin, { title: 'Country railway' }).expect(201)).body.project;
  const childDraft = (await post(countryList, admin, { isPublished: false }).expect(201)).body.project;
  const detail = list + '/' + draft.id;
  expect((await request(app).get(direct).set(headers(admin))).body.projects.map(p => p.id)).toEqual([draft.id]);
  expect((await request(app).get(direct)).body.projects).toEqual([]);
  await request(app).get(detail).expect(404);
  await request(app).get(detail).set(headers(moderator)).expect(404);
  await request(app).get(detail).set(headers(admin)).expect(200);
  for (const path of [list, parentList]) {
    const aggregate = (await request(app).get(path).set(headers(admin)).expect(200)).body;
    expect(aggregate.canManage).toBe(false);
    expect(aggregate.projects.map(p => p.id)).toEqual([descendant.id]);
  }
  await request(app).put(detail).set(headers(moderator)).send({ ...payload, revision: 1 }).expect(403);
  await request(app).put(detail).set(headers(admin)).send({ ...payload, title: 'Cross-border rail network', authority: 'EU', revision: 1 }).expect(200);
  await request(app).put(detail).set(headers(admin)).send({ ...payload, revision: 1 }).expect(409);
  const publicDetail = (await request(app).get('/api/locations/' + continent.slug + '/projects/' + draft.id).expect(200)).body;
  expect(publicDetail.project.current.title).toBe('Cross-border rail network');
  expect(publicDetail.history.map(h => h.revision)).toEqual([2]);
  expect((await request(app).get(direct).expect(200)).body.projects.map(p => p.id)).toEqual([draft.id]);
  for (const path of [list, parentList]) {
    const aggregate = (await request(app).get(path).expect(200)).body;
    expect(aggregate.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: draft.id, owner: expect.objectContaining({ slug: continent.slug }) }),
      expect.objectContaining({ id: descendant.id, owner: expect.objectContaining({ slug: country.slug }) }),
    ]));
    expect(aggregate.projects).toHaveLength(2);
    expect(aggregate.projects.map(p => p.id)).not.toContain(childDraft.id);
  }
  await request(app).get(countryList + '/' + draft.id).expect(404);
  await request(app).get(parentList + '/' + draft.id).expect(404);
  await request(app).put(countryList + '/' + draft.id).set(headers(admin)).send({ ...payload, revision: 2 }).expect(404);
  const voted = await request(app).put(detail + '/vote').set(headers(author)).send({ question: 'support', answer: 'positive' }).expect(200);
  expect(voted.body.opinions.support).toMatchObject({ positive: 1, mine: 'positive' });
  await request(app).put(detail).set(headers(admin)).send({ ...payload, revision: 2, isPublished: false }).expect(200);
  await request(app).get(detail).expect(404);
  await request(app).put(detail + '/vote').set(headers(author)).send({ question: 'support', answer: 'positive' }).expect(404);
});
