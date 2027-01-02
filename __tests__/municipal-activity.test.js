const express = require('express');
const request = require('supertest');
const { sequelize, Location, LocationRole, User, UserLocationRole, Suggestion, SuggestionVote, Solution, Organization } = require('../src/models');
const activityController = require('../src/controllers/municipalActivityController');
const suggestionController = require('../src/controllers/suggestionController');
const progressController = require('../src/controllers/proposalProgressController');

const app = express();
const users = {};
app.use(express.json(), (req, res, next) => {
  req.user = users[req.get('Test-User')];
  next();
});
app.get('/municipal/:locationId', activityController.list);
app.get('/proposal/:id', suggestionController.getSuggestionById);
app.patch('/proposal/:id', progressController.update);

let town, neighborhood, otherTown, waiting, answered, hidden, outside;
const pathFor = view => `/municipal/${town.id}${view ? '?view=' + view : ''}`;
const as = (method, path, user) => request(app)[method](path).set('Test-User', user);

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const place = (name, type, parent) => Location.create({ name, type, slug: name.toLowerCase(), parent_id: parent?.id });
  const region = await place('Region', 'prefecture');
  town = await place('Town', 'municipality', region);
  neighborhood = await place('Neighborhood', 'electoral_district', town);
  otherTown = await place('Other', 'municipality');

  for (const [name, role] of [['resident', 'viewer'], ['mayor', 'viewer'], ['staff', 'regional_admin'], ['former', 'viewer']]) {
    users[name] = await User.create({ username: name, email: `${name}@example.test`, password: 'Password123!', role });
  }
  await LocationRole.create({ locationId: town.id, userId: users.mayor.id, roleKey: 'mayor', isActive: true });
  await LocationRole.create({ locationId: town.id, userId: users.former.id, roleKey: 'mayor', isActive: false });
  await UserLocationRole.create({ userId: users.staff.id, roleKey: 'regional_admin', locationId: region.id });
  const report = (title, overrides) => Suggestion.create({
    title, body: 'A practical report from the community.', type: 'problem', mapIssueType: 'trash',
    authorId: users.resident.id, locationId: neighborhood.id, hideCreator: true, ...overrides,
  });
  waiting = await report('Waiting for reply', {
    mapLat: 38, mapLng: 23,
    category: 'Περιβάλλον & Ενέργεια',
    photos: [{ url: '/uploads/report.jpg', caption: 'Report' }, { url: '/uploads/second.jpg' }],
  });
  await sequelize.getQueryInterface().bulkUpdate('Suggestions', { updatedAt: '2024-01-01 00:00:00.000 +00:00' }, { id: waiting.id });
  answered = await report('Already answered', { status: 'under_review', progress: { stage: 'response', response: 'Inspection booked.' } });
  hidden = await report('Hidden from public view', { visibility: 'private' });
  outside = await report('Outside the municipality', { locationId: otherTown.id });
  await report('Completed work', { status: 'implemented' });
  await report('An idea for the town', { type: 'idea', category: 'Παιδεία & Έρευνα', locationId: town.id, mapIssueType: null });
});

afterAll(() => sequelize.close());

test('location pages count and show only direct activity, even between a parent and a child', async () => {
  const path = '/municipal/' + town.id + '?includeDescendants=false';
  const { body } = await request(app).get(path).expect(200);
  expect(body.pagination.total).toBe(1);
  expect(body.data).toMatchObject([{ title: 'An idea for the town' }]);
  expect(body.areas).toMatchObject([{ id: town.id }]);
  await request(app).get(path + '&area=' + neighborhood.id).expect(400);
  const child = await request(app).get('/municipal/' + neighborhood.id + '?includeDescendants=false').expect(200);
  expect(child.body.data.map(row => row.location.id)).toEqual([neighborhood.id, neighborhood.id, neighborhood.id]);
});

test('parent pages show public activity without inheriting response rights', async () => {
  const path = '/municipal/' + town.parent_id;
  const { body } = await as('get', path, 'staff').expect(200);
  expect(body.canRespond).toBe(false);
  const ids = body.data.map(item => item.id);
  expect(ids).toContain(waiting.id);
  expect(ids).not.toContain(hidden.id);
  expect(ids).not.toContain(outside.id);
  await as('get', path + '?view=needs-response', 'staff').expect(403);
  await request(app).get(path + '?view=overview').expect(200);
});

test('overview ranks public issues by positive votes and scopes solutions, projects and organizations', async () => {
  const authorId = users.resident.id;
  for (const item of [hidden, outside, waiting, answered]) {
    await SuggestionVote.create({ targetType: 'suggestion', targetId: item.id, userId: authorId, value: 1 });
    await Solution.create({ suggestionId: item.id, body: 'Repair ' + item.title, authorId });
  }
  await SuggestionVote.create({ targetType: 'suggestion', targetId: waiting.id, userId: users.staff.id, value: 1 });
  for (const [slug, locationId, isPublic] of [['club', neighborhood.id, true], ['private', town.id, false], ['outside', otherTown.id, true]]) {
    await Organization.create({ slug, name: slug, locationId, isPublic, type: 'organization', createdByUserId: authorId });
  }
  const idea = await Suggestion.findOne({ where: { type: 'idea' } });
  await Solution.create({ suggestionId: idea.id, body: 'Just a comment', authorId });
  const project = await Suggestion.findOne({ where: { status: 'implemented' } });
  await project.update({ progress: { stage: 'completed', history: ['internal'] } });
  const { body: { data } } = await request(app).get(pathFor('overview')).expect(200);
  expect(data.issues.map(issue => [issue.id, Number(issue.support)])).toEqual([[waiting.id, 2], [answered.id, 1]]);
  expect(data.solutions.map(solution => solution.excerpt)).toEqual(['Repair Already answered', 'Repair Waiting for reply']);
  expect(data.projects).toEqual([expect.objectContaining({ id: project.id, stage: 'completed' })]);
  expect(data.organizations).toEqual([{ name: 'club', slug: 'club' }]);
  expect(data.organizationCount).toBe(1);
  const direct = await request(app).get(pathFor('overview')).query({ includeDescendants: false }).expect(200);
  expect(direct.body.data).toMatchObject({ issues: [], solutions: [], projects: [], organizationCount: 0 });
  expect(JSON.stringify(data)).not.toMatch(/authorId|history|userId/);
});

test('organization total includes public entries beyond the six preview links', async () => {
  await Organization.bulkCreate(Array.from({ length: 7 }, (_, index) => ({
    name: 'Group ' + index, slug: 'group-' + index, locationId: town.id,
    isPublic: true, type: 'organization', createdByUserId: users.resident.id,
  })));
  const { body: { data } } = await request(app).get(pathFor('overview')).expect(200);
  expect(data.organizations).toHaveLength(6);
  expect(data.organizationCount).toBeGreaterThanOrEqual(7);
});

test('public activity includes the location tree, protects the author, and shows response links only where a response exists', async () => {
  const result = await request(app).get(pathFor('issues')).expect(200);
  expect(result.body.canRespond).toBe(false);
  expect(result.body.data).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: waiting.id, location: expect.objectContaining({ id: neighborhood.id }), hasResponse: false }),
    expect.objectContaining({ id: answered.id, hasResponse: true, stage: 'response' }),
  ]));
  expect(result.body.data.map(item => item.id)).not.toContain(hidden.id);
  expect(result.body.data.map(item => item.id)).not.toContain(outside.id);
  const card = result.body.data.find(item => item.id === waiting.id);
  expect([Number(card.mapLat), Number(card.mapLng)]).toEqual([38, 23]);
  expect(card).toMatchObject({ category: 'Περιβάλλον & Ενέργεια', photoUrl: '/uploads/report.jpg' });
  expect(card).not.toHaveProperty('photos');
  expect(card).not.toHaveProperty('authorId');
  const proposals = await request(app).get(pathFor('proposals')).expect(200);
  expect(proposals.body.pagination.total).toBe(1);
  expect(proposals.body.data.map(item => item.title)).toEqual(['An idea for the town']);
});

test('the queue is scoped to active municipal roles and filters unaddressed items by area, issue category and age', async () => {
  const queuePath = pathFor('needs-response');
  const issueQueue = pathFor('issues') + '&needsResponse=true';
  await request(app).get(issueQueue).expect(403);
  const issues = await as('get', issueQueue, 'mayor').expect(200);
  expect(issues.body.data.map(item => item.id)).toContain(waiting.id);
  expect(issues.body.data.map(item => item.id)).not.toContain(answered.id);
  const proposalQueue = pathFor('proposals') + '&needsResponse=true';
  const proposals = await as('get', proposalQueue, 'mayor').query({ category: 'Παιδεία & Έρευνα' }).expect(200);
  const otherCategory = await as('get', proposalQueue, 'mayor').query({ category: 'Άλλο' }).expect(200);
  expect(otherCategory.body.pagination.total).toBe(0);
  expect(proposals.body.data.map(item => item.title)).toEqual(['An idea for the town']);
  await request(app).get(queuePath).expect(403);
  await as('get', queuePath, 'resident').expect(403);
  await as('get', queuePath, 'former').expect(403);
  await as('get', `/municipal/${otherTown.id}?view=needs-response`, 'mayor').expect(403);
  await as('get', `${queuePath}&area=${otherTown.id}`, 'mayor').expect(400);

  const filters = `&area=${neighborhood.id}&category=trash&olderThan=7`;
  for (const user of ['mayor', 'staff']) {
    const response = await as('get', queuePath + filters, user).expect(200);
    expect(response.body.canRespond).toBe(true);
    expect(response.body.data.map(item => item.id)).toEqual([waiting.id]);
  }
  const queue = await as('get', queuePath, 'mayor').expect(200);
  expect(queue.body.data.map(item => item.id)).not.toContain(answered.id);
});

test('authorized mayors can publish a response to local public activity, which leaves the queue', async () => {
  const endpoint = `/proposal/${waiting.id}`;
  const draft = { revision: 0, stage: 'response', responsibleBody: 'Town hall', response: 'Repair scheduled.', note: 'Public works reviewed the report.', cost: '', milestones: '', evidenceUrl: '' };
  expect((await as('get', endpoint, 'mayor').expect(200)).body.data.canPublishProgress).toBe(true);
  await as('patch', `/proposal/${outside.id}`, 'mayor').send(draft).expect(403);
  await as('patch', `/proposal/${hidden.id}`, 'mayor').send(draft).expect(403);
  await as('patch', endpoint, 'former').send(draft).expect(403);
  const published = await as('patch', endpoint, 'mayor').send(draft).expect(200);
  expect(published.body.data.progress.history[0].publisherRole).toBe('municipalStaff');
  const queue = await as('get', pathFor('needs-response'), 'mayor').expect(200);
  expect(queue.body.data.map(item => item.id)).not.toContain(waiting.id);
});
