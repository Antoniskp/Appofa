const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { sequelize, User, Location, LocationEvent, LocationImprovement, LocationSection, UserLocationRole } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');

const app = express();
app.use(express.json());
app.use('/api/locations', require('../src/routes/locationRoutes'));
app.use('/api/calendar', require('../src/routes/calendarRoutes'));
app.use('/api/auth', require('../src/routes/authRoutes'));
app.use('/api/admin', require('../src/routes/adminRoutes'));

function headers(user) {
  const csrf = `regional-test-${user.id}`;
  storeCsrfToken(csrf, user.id);
  return {
    Authorization: `Bearer ${jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET)}`,
    Cookie: `csrf_token=${csrf}`,
    'x-csrf-token': csrf,
  };
}

const assignmentsAt = location => `/api/locations/${location.id}/platform-roles`;
const sectionsAt = location => `/api/locations/${location.id}/sections`;
const improvementsAt = location => `/api/locations/${location.id}/improvements`;
const dashboard = '/api/locations/regional-admin';
const grant = (actor, user, location) =>
  request(app).post(assignmentsAt(location)).set(headers(actor)).send({ userId: user.id, roleKey: 'regional_admin' });
const userAt = (username, role, location) =>
  User.create({ emailVerified: true, username, email: `${username}@example.test`, role, homeLocationId: location.id });
const section = { type: 'official_links', content: { links: [{ label: 'Town hall', url: 'https://town.example.org' }] } };

let country, region, town, otherRegion, admin, secondAdmin, moderator, regional, resident;

beforeAll(async () => {
  await sequelize.sync({ force: true });
  country = await Location.create({ name: 'Country', slug: 'country', type: 'country' });
  region = await Location.create({ name: 'Region', slug: 'region', type: 'prefecture', parent_id: country.id });
  town = await Location.create({ name: 'Town', slug: 'town', type: 'municipality', parent_id: region.id });
  otherRegion = await Location.create({ name: 'Other', slug: 'other', type: 'prefecture', parent_id: country.id });
  admin = await userAt('admin', 'admin', town);
  secondAdmin = await userAt('second_admin', 'admin', town);
  moderator = await userAt('moderator', 'moderator', town);
  resident = await userAt('resident', 'viewer', town);
  regional = await userAt('regional', 'viewer', otherRegion);
  await UserLocationRole.create({ userId: moderator.id, roleKey: 'moderator', locationId: region.id });
});

afterAll(() => sequelize.close());

test('only full admins manage assignments at the regional root, and revocation takes effect with the same session', async () => {
  const sessionHeaders = headers(regional);
  await request(app).get(dashboard).set(sessionHeaders).expect(403);
  await grant(moderator, regional, region).expect(403);
  await grant(admin, regional, country).expect(400);
  await grant(admin, secondAdmin, region).expect(409);
  const first = await grant(admin, regional, region).expect(201);
  const second = await grant(admin, regional, otherRegion).expect(201);
  await grant(admin, regional, region).expect(409);
  await grant(regional, resident, region).expect(403);

  const firstUrl = `${assignmentsAt(region)}/${first.body.assignment.id}`;
  await request(app).delete(firstUrl).set(headers(regional)).expect(403);
  await request(app).delete(firstUrl).set(headers(moderator)).expect(403);
  await request(app).put(`/api/auth/users/${regional.id}/role`).set(headers(moderator))
    .send({ role: 'moderator', locationId: region.id }).expect(403);

  const scoped = await request(app).get(dashboard).set(sessionHeaders).expect(200);
  expect(scoped.headers['cache-control']).toBe('private, no-store');
  expect(scoped.body.items.map(item => item.id)).toEqual([otherRegion.id, region.id, town.id]);
  expect(scoped.body.items.map(item => item.canDelegate)).toEqual([false, false, true]);
  await request(app).delete(firstUrl).set(headers(admin)).expect(200);
  const remaining = await request(app).get(dashboard).set(sessionHeaders).expect(200);
  expect(remaining.body.items.map(item => item.id)).toEqual([otherRegion.id]);
  await request(app).delete(`${assignmentsAt(otherRegion)}/${second.body.assignment.id}`).set(headers(admin)).expect(200);
  expect((await regional.reload()).role).toBe('viewer');
  await request(app).get(dashboard).set(sessionHeaders).expect(403);
});

test('regional administration only exposes and modifies local work within the assigned location tree', async () => {
  await grant(admin, regional, region).expect(201);
  const scope = headers(regional);
  await request(app).put(`/api/auth/users/${secondAdmin.id}/role`).set(scope).send({ role: 'viewer' }).expect(403);
  await request(app).put(`/api/auth/users/${secondAdmin.id}/role`).set(headers(moderator))
    .send({ role: 'moderator', locationId: region.id }).expect(403);
  expect((await secondAdmin.reload()).role).toBe('admin');
  await request(app).get('/api/admin/activity').set(scope).expect(403);
  await request(app).put(`/api/locations/${town.id}`).set(scope).send({ parent_id: otherRegion.id }).expect(403);

  const outsideDraft = await LocationSection.create({ ...section, locationId: otherRegion.id, isPublished: false });
  const outsideSections = await request(app).get(sectionsAt(otherRegion)).set(scope).expect(200);
  expect(outsideSections.body.sections).toEqual([]);
  await request(app).post(sectionsAt(otherRegion)).set(scope).send(section).expect(403);
  await request(app).post(sectionsAt(country)).set(scope).send(section).expect(403);
  await request(app).post(sectionsAt(town)).set('Authorization', scope.Authorization).send(section).expect(403);
  const localDraft = await request(app).post(sectionsAt(town)).set(scope).send(section).expect(201);
  const localSections = await request(app).get(sectionsAt(town)).set(scope).expect(200);
  expect(localSections.body.sections.map(item => item.id)).toEqual([localDraft.body.section.id]);
  await request(app).put(`${sectionsAt(town)}/${outsideDraft.id}`).set(scope).send({ isPublished: true }).expect(404);
  await request(app).put(`${sectionsAt(town)}/${localDraft.body.section.id}`).set(scope).send({ isPublished: true }).expect(200);

  const draftEvent = {
    title: 'Town event', description: 'Community meeting', start: new Date('2026-12-10T12:00:00Z'),
    end: new Date('2026-12-10T13:00:00Z'), timezone: 'UTC', status: 'pending', authorId: resident.id,
  };
  const localEvent = await LocationEvent.create({ ...draftEvent, locationId: town.id });
  const outsideEvent = await LocationEvent.create({ ...draftEvent, locationId: otherRegion.id });
  const events = await request(app).get(dashboard).query({ view: 'events' }).set(scope).expect(200);
  expect(events.body.items.map(event => event.id)).toEqual([localEvent.id]);
  await request(app).get(`/api/calendar/events/${outsideEvent.id}`).set(scope).expect(404);
  await request(app).patch(`/api/calendar/events/${outsideEvent.id}`).set(scope)
    .send({ action: 'publish', revision: 0 }).expect(403);
  await request(app).patch(`/api/calendar/events/${localEvent.id}`).set(scope)
    .send({ action: 'publish', revision: 0 }).expect(200);

  const proposal = { authorId: resident.id, kind: 'addition', field: 'description', originalValue: '', proposedValue: 'Public library.' };
  const localProposal = await LocationImprovement.create({ ...proposal, locationId: town.id });
  const outsideProposal = await LocationImprovement.create({ ...proposal, locationId: otherRegion.id });
  const locations = await request(app).get(dashboard).set(scope).expect(200);
  expect(locations.body.items.find(item => item.id === town.id).pendingContributions).toBe(1);
  await request(app).get(improvementsAt(otherRegion)).query({ view: 'review' }).set(scope).expect(403);
  await request(app).patch(`${improvementsAt(otherRegion)}/${outsideProposal.id}/review`).set(scope)
    .send({ status: 'accepted', revision: 0 }).expect(403);
  await request(app).patch(`${improvementsAt(town)}/${localProposal.id}/review`).set(scope)
    .send({ status: 'accepted', revision: 0 }).expect(200);
  expect((await town.reload()).description).toBe('Public library.');

  await request(app).put(`/api/auth/users/${regional.id}/role`).set(headers(admin)).send({ role: 'viewer' }).expect(200);
  expect(await UserLocationRole.count({ where: { userId: regional.id, roleKey: 'regional_admin' } })).toBe(0);
  await request(app).get(dashboard).set(scope).expect(403);
});

test('regional admins delegate only below their scope, and grants confer the same rights in the child tree', async () => {
  const ward = await Location.create({ name: 'Ward', slug: 'ward', type: 'municipality', parent_id: town.id });
  const delegate = await userAt('delegate', 'viewer', town);
  const wardAdmin = await userAt('ward_admin', 'viewer', ward);
  const outsideAdmin = await userAt('outside_admin', 'viewer', otherRegion);
  await grant(admin, regional, region).expect(201);
  const outsideGrant = await grant(admin, outsideAdmin, otherRegion).expect(201);
  const parentHeaders = headers(regional);
  const childHeaders = headers(delegate);
  await request(app).get(assignmentsAt(region)).set(parentHeaders).expect(403);
  await request(app).get(assignmentsAt(otherRegion)).set(parentHeaders).expect(403);
  await grant(regional, delegate, otherRegion).expect(403);
  await grant(regional, delegate, country).expect(403);
  await grant(regional, secondAdmin, town).expect(409);
  await grant(regional, regional, town).expect(403);
  await request(app).post(assignmentsAt(town)).set(parentHeaders).send({ userId: delegate.id, roleKey: 'moderator' }).expect(403);
  await request(app).delete(`${assignmentsAt(otherRegion)}/${outsideGrant.body.assignment.id}`).set(parentHeaders).expect(403);

  const childGrant = await grant(regional, delegate, town).expect(201);
  const childAssignments = await request(app).get(assignmentsAt(town)).set(parentHeaders).expect(200);
  expect(childAssignments.body.assignments.map(item => item.userId)).toEqual([delegate.id]);
  const childDashboard = await request(app).get(dashboard).set(childHeaders).expect(200);
  expect(childDashboard.body.items.map(item => [item.id, item.canDelegate])).toEqual([[town.id, false], [ward.id, true]]);
  await request(app).post(sectionsAt(ward)).set(childHeaders).send(section).expect(201);
  await request(app).post(sectionsAt(region)).set(childHeaders).send(section).expect(403);
  const wardGrant = await grant(delegate, wardAdmin, ward).expect(201);
  await request(app).post(sectionsAt(ward)).set(headers(wardAdmin)).send(section).expect(201);
  await request(app).delete(`${assignmentsAt(ward)}/${wardGrant.body.assignment.id}`).set(parentHeaders).expect(200);
  expect((await wardAdmin.reload()).role).toBe('viewer');

  await request(app).delete(`${assignmentsAt(town)}/${childGrant.body.assignment.id}`).set(parentHeaders).expect(200);
  await request(app).get(dashboard).set(childHeaders).expect(403);
  await request(app).post(sectionsAt(ward)).set(childHeaders).send(section).expect(403);
  expect((await outsideAdmin.reload()).role).toBe('regional_admin');
});
