const express = require('express');
const request = require('supertest');
const { sequelize, User, Location, UserLocationRole, MunicipalDeclaration } = require('../src/models');
const { generateToken } = require('../src/services/authService');
const { storeCsrfToken } = require('../src/utils/csrf');
const migration = require('../src/migrations/20270101000001-municipal-declarations');

process.env.JWT_SECRET = 'test-declarations';
const app = express();
app.use(express.json());
app.use('/api/auth', require('../src/routes/authRoutes'));
const url = '/api/auth/municipal-declarations';
let member, moderator, admin, town, other, region;

function api(user, route = '', body) {
  const token = 'csrf-claim-' + user.id;
  storeCsrfToken(token, user.id);
  const call = request(app)[body ? 'post' : 'get'](url + route)
    .set('Cookie', ['auth_token=' + generateToken(user), 'csrf_token=' + token]).set('x-csrf-token', token);
  return body ? call.send(body) : call;
}
async function submit(user, kind, action, id = null, locationId) {
  const result = await api(user, '', { kind, id, action, locationId, accepted: true }).expect(200);
  return result.body.data.filter(row => row.kind === kind);
}
const decide = (user, row, action, method) => api(user, '/reviews/' + row.id, { action, method });

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const q = sequelize.getQueryInterface();
  await migration.down(q);
  await migration.up(q, require('sequelize'));
  await q.removeColumn('PollVotes', 'localRoles');
  await require('../src/migrations/20270101000004-local-participation').up(q, require('sequelize'));
  region = await Location.create({ name: 'Region', type: 'prefecture', slug: 'region' });
  town = await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: region.id });
  other = await Location.create({ name: 'Other', type: 'municipality', slug: 'other' });
  const account = role => User.create({ username: role, email: role + '@test.org', role, homeLocationId: other.id });
  member = await account('viewer');
  moderator = await account('moderator');
  admin = await account('admin');
  await UserLocationRole.create({ userId: moderator.id, roleKey: 'moderator', locationId: region.id });
});
beforeEach(() => MunicipalDeclaration.destroy({ where: {} }));
afterAll(() => sequelize.close());

test('requires authentication, CSRF, explicit consent and a municipality', async () => {
  await request(app).get(url).expect(401);
  await request(app).post(url).set('Cookie', 'auth_token=' + generateToken(member)).send({}).expect(403);
  const body = { kind: 'voter', action: 'declare', locationId: town.id, id: null };
  await api(member, '', body).expect(400);
  await api(member, '', { ...body, accepted: true, locationId: region.id }).expect(400);
  await api(member, '/reviews').expect(403);
  expect(await MunicipalDeclaration.count()).toBe(0);
});

test('scopes each review to the requested town, independently of home and account verification', async () => {
  const [res] = await submit(member, 'resident', 'declare', null, other.id);
  const [vote] = await submit(member, 'voter', 'declare', null, town.id);
  expect((await api(admin, '/reviews')).body.data.count).toBe(0);
  const [resident] = await submit(member, 'resident', 'request', res.id);
  const [voter] = await submit(member, 'voter', 'request', vote.id);
  const queue = (await api(moderator, '/reviews')).body.data;
  expect(queue.rows.map(item => item.id)).toEqual([voter.id]);
  expect(queue.rows[0].applicant.email).toBeUndefined();
  await decide(moderator, resident, 'approve', 'personal').expect(403);
  await decide(moderator, voter, 'approve', 'personal').expect(400);
  await decide(moderator, voter, 'approve', 'evidence').expect(200);
  await decide(moderator, voter, 'reject').expect(409);
  expect((await api(member)).body.data.map(row => row.status)).toEqual(['pending', 'confirmed']);
  expect((await api(admin)).body.data).toEqual([]);
  expect(await member.reload()).toMatchObject({ isVerified: false, homeLocationId: other.id });
  const history = (await api(moderator, '/reviews?view=history')).body.data.rows;
  expect(history[0]).toMatchObject({ reviewerId: moderator.id, method: 'evidence', status: 'confirmed' });
  await decide(moderator, voter, 'revoke').expect(403);
  await decide(admin, voter, 'revoke').expect(200);
  expect((await api(member)).body.data[1].status).toBe('revoked');
});

test('a voter transfer stays locked until approved, including after rejection or cancellation', async () => {
  const [initial] = await submit(member, 'voter', 'declare', null, other.id);
  const [, change] = await submit(member, 'voter', 'declare', initial.id, town.id);
  expect(change).toMatchObject({ status: 'pending', slot: 'change' });
  await decide(moderator, change, 'reject').expect(200);
  const [, retry] = await submit(member, 'voter', 'request', change.id);
  await submit(member, 'voter', 'cancel', retry.id);
  await decide(moderator, retry, 'approve', 'evidence').expect(409);
  const [active, next] = await submit(member, 'voter', 'declare', initial.id, town.id);
  expect(active.municipality.id).toBe(other.id);
  await decide(moderator, next, 'approve', 'evidence').expect(200);
  expect((await api(member)).body.data).toMatchObject([{ slot: 'current', status: 'confirmed', municipality: { id: town.id } }]);
});

test('moving resets only residence and leaves an audit record', async () => {
  const [row] = await submit(member, 'resident', 'declare', null, town.id);
  const [pending] = await submit(member, 'resident', 'request', row.id);
  await decide(moderator, pending, 'approve', 'personal').expect(200);
  await submit(member, 'voter', 'declare', null, town.id);
  const [moved] = await submit(member, 'resident', 'declare', pending.id, other.id);
  expect(moved).toMatchObject({ status: 'declared', municipality: { id: other.id } });
  expect((await MunicipalDeclaration.findByPk(pending.id)).archivedAt).toBeTruthy();
  const exported = await require('../src/services/accountExport')(member.id);
  expect(exported.participation.municipalDeclarations.some(item => item.kind === 'voter' && item.locationId === town.id)).toBe(true);
});

test.each(['moderator', 'admin'])('%s cannot review their own declaration', async role => {
  const actor = role === 'admin' ? admin : moderator;
  const [row] = await submit(actor, 'resident', 'declare', null, town.id);
  const [pending] = await submit(actor, 'resident', 'request', row.id);
  expect((await api(actor, '/reviews')).body.data.rows).toEqual([]);
  await decide(actor, pending, 'approve', 'personal').expect(403);
});

test('candidate listing needs explicit consent and revocation clears it', async () => {
  const [row] = await submit(member, 'voter', 'declare', null, town.id);
  const opt = (id, enabled) => api(member, '', { kind: 'voter', id, action: 'candidacy', enabled });
  await opt(row.id, true).expect(409);
  const [pending] = await submit(member, 'voter', 'request', row.id);
  await decide(moderator, pending, 'approve', 'evidence').expect(200);
  expect((await api(member)).body.data[0].candidateOptIn).toBe(false);
  await opt(pending.id, true).expect(200);
  expect((await api(member)).body.data[0].candidateOptIn).toBe(true);
  await decide(admin, pending, 'revoke').expect(200);
  expect((await api(member)).body.data[0].candidateOptIn).toBe(false);
});

test('the private district and candidate areas follow only the current voting municipality', async () => {
  const { MunicipalityDistrictMap } = require('../src/models');
  const users = require('../src/services/userService');
  const district = await Location.create({ name: 'District', slug: 'gr-electoral-arta', type: 'electoral_district' });
  await MunicipalityDistrictMap.create({ municipalityId: town.id, electoralDistrictId: district.id });
  const [row] = await submit(member, 'voter', 'declare', null, town.id);
  expect(await users.getUserProfile(member.id)).toMatchObject({
    homeLocationId: other.id, votingLocationId: town.id, electoralDistrictSlug: district.slug, candidateLocations: [],
  });
  await expect(users.updateUserProfile(member.id, { electoralDistrictSlug: 'gr-electoral-athens-a' })).rejects.toMatchObject({ status: 400 });
  const [pending] = await submit(member, 'voter', 'request', row.id);
  await decide(moderator, pending, 'approve', 'evidence').expect(200);
  await submit(member, 'voter', 'declare', pending.id, other.id);
  const profile = await users.getUserProfile(member.id);
  expect(profile.candidateLocations.map(place => place.id)).toEqual([town.id, region.id, district.id]);
  const second = await Location.create({ name: 'Second', slug: 'gr-electoral-athens-a', type: 'electoral_district' });
  await MunicipalityDistrictMap.create({ municipalityId: town.id, electoralDistrictId: second.id });
  expect((await users.getUserProfile(member.id)).electoralDistrictSlug).toBeNull();
});
