const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const { sequelize, User, Organization, OrganizationMember, OrganizationClaimRequest, Location } = require('../src/models');
const { storeCsrfToken } = require('../src/utils/csrf');
const app = express();
app.use(express.json());
app.use('/api/organizations', require('../src/routes/organizationRoutes'));

function headers(user) {
  const csrf = 'ballots-csrf-' + user.id;
  storeCsrfToken(csrf, user.id);
  const token = jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET);
  return { Cookie: ['auth_token=' + token, 'csrf_token=' + csrf], 'x-csrf-token': csrf };
}

let owner, staff, party, district, second, existing, url, path;
const newPerson = { firstName: 'Άννα', lastName: 'Παππά' };
beforeAll(async () => {
  await sequelize.sync({ force: true });
  owner = await User.create({ emailVerified: true, username: 'representative' });
  staff = await User.create({ emailVerified: true, username: 'staff', role: 'admin' });
  party = await Organization.create({ name: 'Ballot Party', type: 'party', slug: 'ballots', isVerified: true, createdByUserId: owner.id });
  const claim = await OrganizationClaimRequest.create({ userId: owner.id, organizationId: party.id, status: 'approved', supportingStatement: 'Approved representative' });
  await OrganizationMember.create({ organizationId: party.id, userId: owner.id, partyClaimId: claim.id, role: 'owner', status: 'active' });
  [district, second] = await Location.bulkCreate(['North', 'South'].map(name => ({ name, slug: name, type: 'electoral_district' })));
  existing = await User.create({ emailVerified: true, firstNameNative: 'Alex', lastNameNative: 'Smith', slug: 'alex-smith', claimStatus: 'unclaimed', profileVisibility: 'public' });
  url = '/api/organizations/' + party.id + '/ballots';
  path = url + '/' + district.id;
});
afterAll(() => sequelize.close());

test('only approved representatives may edit and only electoral districts and public persons are accepted', async () => {
  const city = await Location.create({ name: 'City', slug: 'city', type: 'municipality' });
  const input = { action: 'publish', version: 0, entries: [newPerson] };
  await request(app).get(url + '?edit=true').set(headers(staff)).expect(403);
  await request(app).put(path).set(headers(staff)).send(input).expect(403);
  await request(app).put(path).set('Cookie', headers(owner).Cookie[0]).send(input).expect(403);
  await request(app).put(url + '/' + city.id).set(headers(owner)).send(input).expect(400);
  const pick = { personId: existing.id };
  for (const entries of [[], [pick, pick], [newPerson, { firstName: 'ΑΝΝΑ', lastName: 'ΠΑΠΠΑ' }], [{ personId: owner.id }], [{ firstName: 'No' }]]) {
    await request(app).put(path).set(headers(owner)).send({ ...input, entries }).expect(400);
  }
  expect(await User.count({ where: { lastNameNative: newPerson.lastName } })).toBe(0);
});

test('district drafts, publication, revisions and withdrawal keep draft names private', async () => {
  const edit = headers(owner);
  const entries = [{ personId: existing.id }, newPerson];
  const write = (version, action, list = entries) => request(app).put(path).set(edit).send({ action, version, entries: list });
  const search = await request(app).get(url + '/people?search=Alex').set(edit).expect(200);
  expect(search.body.data[0]).toEqual({ personId: existing.id, name: 'Alex Smith', slug: 'alex-smith' });
  await write(0, 'draft').expect(200);
  expect((await request(app).get(url)).body.data.ballots).toEqual([]);
  expect(await User.count({ where: { lastNameNative: newPerson.lastName } })).toBe(0);
  await write(0, 'publish').expect(409);
  await write(1, 'publish').expect(200);
  const created = await User.findOne({ where: { lastNameNative: newPerson.lastName } });
  expect(created).toMatchObject({ claimStatus: 'unclaimed', profileVisibility: 'public', createdByUserId: owner.id, password: null });
  await write(2, 'draft', [{ personId: created.id }]).expect(200);
  await request(app).put(url + '/' + second.id).set(edit).send({ version: 0, action: 'draft', entries: [newPerson] }).expect(200);
  const read = async () => (await request(app).get(url).expect(200)).body.data;
  const data = await read();
  expect(data.districts.map(d => d.id)).toEqual([district.id]);
  expect(data.ballots[0].published.map(p => p.personId)).toEqual([existing.id, created.id]);
  expect(data.ballots[0]).not.toHaveProperty('draft');
  await existing.update({ profileVisibility: 'hidden' });
  expect((await read()).ballots[0].published.map(p => p.personId)).toEqual([created.id]);
  await write(3, 'withdraw').expect(200);
  expect((await read()).ballots).toEqual([]);
  const privateData = (await request(app).get(url + '?edit=true').set(edit).expect(200)).body.data;
  expect(privateData.ballots.find(b => b.districtId === district.id).draft[0].personId).toBe(created.id);
  await write(4, 'publish', [{ personId: created.id }]).expect(200);
  expect(await User.count({ where: { lastNameNative: newPerson.lastName } })).toBe(1);
  await party.update({ isVerified: false });
  expect((await read()).ballots).toEqual([]);
  await write(5, 'withdraw').expect(403);
});
