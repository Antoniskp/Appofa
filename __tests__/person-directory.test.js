const express = require('express');
const request = require('supertest');
const {
  sequelize, User, Location, LocationRole, GovernmentPosition, GovernmentCurrentHolder,
  Organization, OrganizationRole, UserPoliticalAffiliation,
} = require('../src/models');
const { createProfile, updateProfile } = require('../src/services/personService');
const { validateHistory } = require('../src/services/personDirectory');
const { getDirectory } = require('../src/services/personDirectory');
const migration = require('../src/migrations/20261212000000-add-person-history');

const app = express();
app.use('/api/persons', require('../src/routes/personRoutes'));
app.use('/api/auth', require('../src/routes/authRoutes'));
const url = '/api/auth/users/directory';
const former = {
  kind: 'role', key: 'mayor', area: 'Πάτρα', start: '2019-01-01', end: '2022-10-10',
  source: 'https://example.org/council',
};
const current = {
  kind: 'role', key: 'minister', organization: 'Υπουργείο Υγείας', start: '2023-01-01',
  source: 'https://example.org/ministry',
};
let person;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const admin = await User.create({ username: 'directory-admin', role: 'admin' });
  person = await createProfile(admin.id, 'admin', {
    firstNameNative: 'Ελένη', lastNameNative: 'Μάρκου', firstNameEn: 'Eleni', lastNameEn: 'Markou',
    contactEmail: 'not-in-index@example.org', personHistory: [former, current, {
      kind: 'education', title: 'Ιατρική', start: '2010-02-01', source: 'https://example.org/studies',
    }],
  });
  const party = await Organization.create({ type: 'party', name: 'Δοκιμή', slug: 'directory-party', createdByUserId: admin.id });
  await UserPoliticalAffiliation.create({ userId: person.id, organizationId: party.id, endorsementLevel: 'active' });
  await OrganizationRole.create({ personId: person.id, organizationId: party.id, title: 'Πρόεδρος' });
  const privateParty = await Organization.create({ type: 'party', name: 'Private', slug: 'private', createdByUserId: admin.id, isPublic: false });
  await OrganizationRole.create({ personId: person.id, organizationId: privateParty.id, title: 'Secret' });
  const city = await Location.create({ name: 'Athens', name_local: 'Αθήνα', slug: 'athens', type: 'municipality' });
  const local = await User.create({ slug: 'local', claimStatus: 'unclaimed', firstNameNative: 'Νίκος', position: 'mayor' });
  await LocationRole.create({ userId: local.id, roleKey: 'mayor', locationId: city.id });
  const position = await GovernmentPosition.create({ slug: 'speaker', positionTypeKey: 'parliament_speaker', title: 'Πρόεδρος Βουλής' });
  await GovernmentCurrentHolder.create({ userId: person.id, positionId: position.id, since: '2020-02-03' });
  await User.create({ claimStatus: 'unclaimed', slug: 'legacy', politicalPositions: { title: 'βουλευτής' } });
  await User.create({ claimStatus: 'unclaimed', slug: 'hidden', profileVisibility: 'hidden' });
  await User.create({ username: 'member', profileVisibility: 'public' });
  await User.create({ username: 'signed-in-only', profileVisibility: 'registered' });
  await User.create({ username: 'invisible', profileVisibility: 'hidden' });
  await User.create({ slug: 'media', claimStatus: 'unclaimed', professions: [{ domainId: 'media-journalism', professionId: 'journalist' }] });
});
afterAll(() => sequelize.close());

test('directory only returns public summaries and merges institutional records', async () => {
  const { body } = await request(app).get(url).expect(200);
  expect(body.data.total).toBe(5);
  expect(body.data.filters).not.toHaveProperty('status');
  const byHref = href => body.data.profiles.find(p => p.href === href);
  const first = byHref('/persons/' + person.slug);
  const local = byHref('/persons/local');
  const legacy = byHref('/persons/legacy');
  const media = byHref('/persons/media');
  expect(byHref('/users/member').name).toBe('member');
  expect(first.parties).toEqual(['Δοκιμή']);
  expect(first.roles.map(r => r.key)).toEqual(['mayor', 'minister', 'parliament_speaker', 'party_leader']);
  expect(first).not.toHaveProperty('email');
  expect(JSON.stringify(first)).not.toMatch(/not-in-index|Secret|sessionVersion|claimToken/);
  expect(local.roles).toEqual([expect.objectContaining({ key: 'mayor', status: 'current', area: 'Αθήνα' })]);
  expect(legacy.roles[0]).toMatchObject({ key: 'parliamentary', status: 'unknown' });
  expect(media.roles[0]).toMatchObject({ key: 'journalist', group: 'media' });
  const members = await getDirectory({}, { id: 1 });
  expect(members.profiles.map(p => p.username)).toContain('signed-in-only');
  expect(members.profiles.map(p => p.username)).not.toContain('invisible');
  const search = await getDirectory({ search: 'member' });
  expect(search.total).toBe(1);
  expect(search.profiles[0].href).toBe('/users/member');
});

test('same-tenure filters, Greek search, topic and unknown dates', async () => {
  const search = async query => {
    const data = await getDirectory(Object.fromEntries(new URLSearchParams(query)));
    return data.profiles.map(r => r.href.split('/').pop());
  };
  expect(await search('q=μαρκου+υγειας')).toEqual([person.slug]);
  expect(await search('category=politics&role=minister&year=2020')).toEqual([]);
  expect(await search('category=local&role=mayor&status=current')).toEqual(['local']);
  expect(await search('role=mayor&area=Πάτρα&year=2022')).toEqual([person.slug]);
  expect(await search('role=mayor&status=former&org=Υπουργείο Υγείας')).toEqual([]);
  expect(await search('role=parliamentary&status=current')).toEqual([]);
  expect(await search('role=parliamentary&year=2024')).toEqual([]);
  expect(await search('category=media')).toEqual(['media']);
});

test('options count distinct people and intersect repeated values on a single appointment', async () => {
  const { body } = await request(app).get(url).query({ role: ['minister', 'mayor'] }).expect(200);
  expect(body.data.total).toBe(2);
  expect(body.data.counts.role).toMatchObject({ mayor: 2, minister: 1 });
  expect(body.data.counts.party).toEqual({ 'Δοκιμή': 1 });
  expect(body.data.counts.category).toMatchObject({ local: 2, politics: 1 });
  const one = await getDirectory({ role: ['minister', 'mayor'], year: ['2020', '2022'], area: 'Πάτρα' });
  expect(one.total).toBe(1);
  expect(one.profiles[0].first.key).toBe('mayor');
  expect(one.counts.role).toEqual({ mayor: 1 });
  expect(one.counts.org).toEqual({});
  expect((await getDirectory({ category: ['local', 'politics'], search: 'ΜΑΡΚΟΥ' })).counts.category)
    .toEqual({ local: 1, politics: 1 });
});

test('jurisdiction and residence roll up independently and never double-count a person', async () => {
  const country = await Location.create({ name: 'Test country', slug: 'test-country', type: 'country' });
  const region = await Location.create({ name: 'Test region', slug: 'test-region', type: 'prefecture', parent_id: country.id });
  const cities = await Promise.all(['One', 'Two'].map(name =>
    Location.create({ name, slug: 'town-' + name, type: 'municipality', parent_id: region.id })));
  const member = await User.findOne({ where: { username: 'member' } });
  const local = await User.findOne({ where: { slug: 'local' } });
  try {
    await member.update({ homeLocationId: cities[0].id });
    await LocationRole.bulkCreate(cities.map(city => ({ userId: local.id, roleKey: 'mayor', locationId: city.id })));
    const data = await getDirectory({ area: 'loc:' + country.id });
    expect(data.profiles.map(p => p.id)).toEqual([local.id]);
    expect(data.counts.area['loc:' + region.id]).toBe(1);
    expect(data.counts.area['loc:' + cities[1].id]).toBe(1);
    expect(data.locations.find(l => l.id === cities[0].id).parent).toBe(region.id);
    expect((await getDirectory({ area: cities.map(c => 'loc:' + c.id) })).total).toBe(1);
    expect((await getDirectory({ area: cities[0].name })).profiles[0].id).toBe(local.id);
    const residents = await getDirectory({ location: String(region.id) });
    expect(residents.profiles.map(p => p.id)).toEqual([member.id]);
    expect(residents.counts.area).toEqual({});
    expect((await getDirectory({ area: 'loc:' + region.id, location: String(country.id) })).total).toBe(0);
  } finally {
    await member.update({ homeLocationId: null });
    await country.destroy();
  }
});

test('organization categories group official titles without losing portfolios or old links', async () => {
  const ministry = await Organization.create({
    type: 'organization', name: 'Υπουργείο Δοκιμής', slug: 'test-ministry', createdByUserId: person.id,
  });
  const local = await User.findOne({ where: { slug: 'local' } });
  const positions = [
    [person.id, 'Αναπληρώτρια Υπουργός', 'Αναπληρωτής Υπουργός'],
    [local.id, 'Αναπληρωτής Υπουργός (αθλητισμός)', 'ΑΝΑΠΛΗΡΩΤΗΣ ΥΠΟΥΡΓΟΣ'],
    [local.id, 'Υφυπουργός (ενέργεια)', 'Υφυπουργός'],
    [local.id, 'Υπουργός', null],
    [person.id, 'Ειδική σύμβουλος', 'Ηγεσία'],
  ];
  try {
    await OrganizationRole.bulkCreate(positions.map(([personId, title, category]) => ({
      personId, organizationId: ministry.id, title, category,
    })));
    const data = await getDirectory({ role: 'org-αναπληρωτρια υπουργος' });
    expect(data.selectedRole).toBe('alternate_minister');
    expect(data.profiles.map(p => p.first.title).sort()).toEqual(positions.slice(0, 2).map(p => p[1]).sort());
    expect(data.filters.role.filter(([, label]) => label.includes('Υπουργ'))).toEqual([
      ['alternate_minister', 'Αναπληρωτής Υπουργός'], ['minister', 'Υπουργός'],
    ]);
    expect(data.filters.role).toContainEqual(['deputy_minister', 'Υφυπουργός']);
    expect(data.filters.role).toContainEqual(['org-ειδικη συμβουλος', 'Ειδική σύμβουλος']);
    const portfolio = await getDirectory({ category: 'politics', role: 'alternate_minister', search: 'αθλητισμος' });
    expect(portfolio.profiles.map(p => p.href)).toEqual(['/persons/local']);
    const ministers = await getDirectory({ role: 'org-υπουργος' });
    expect(ministers.total).toBe(2);
    expect((await getDirectory({ role: 'deputy_minister', org: ministry.name })).total).toBe(1);
    await OrganizationRole.update({ category: null }, { where: { organizationId: ministry.id, personId: person.id } });
    expect((await getDirectory({ role: 'alternate_minister' })).total).toBe(1);
  } finally {
    await ministry.destroy();
  }
});

test('history appears on profiles and only moderators can change it', async () => {
  await person.update({ claimedByUserId: person.id });
  await updateProfile(person.id, 'viewer', person.id, { personHistory: [] });
  const { body } = await request(app).get('/api/persons/' + person.slug).expect(200);
  expect(body.data.profile.personHistory).toHaveLength(3);
  expect(body.data.profile.publicRoles[0]).toMatchObject({ key: 'mayor', status: 'former', source: former.source });
  await updateProfile(person.id, 'moderator', person.id, { personHistory: [current] });
  expect((await person.reload()).personHistory).toHaveLength(1);
});

test('one visible result per confirmed link and no hidden profiles', async () => {
  const member = await User.create({ username: 'merged-member', profileVisibility: 'public' });
  const linked = await User.create({
    slug: 'linked-profile', firstNameNative: 'Linked', claimStatus: 'claimed',
    claimedByUserId: member.id, profileVisibility: 'public',
  });
  const hidden = await User.findOne({ where: { username: 'invisible' } });
  const { body, headers } = await request(app).get(url).query({ compare: [member.id, hidden.id, linked.id].join(',') }).expect(200);
  expect(headers['cache-control']).toContain('no-store');
  expect(body.data.profiles.filter(p => [member.id, linked.id].includes(p.id))).toHaveLength(1);
  expect(body.data.profiles.map(p => p.id)).not.toContain(hidden.id);
  expect(body.data).not.toHaveProperty('selected');
  expect((await getDirectory({ search: member.username })).profiles[0].id).toBe(linked.id);
});

test('filters before paginating across pages', async () => {
  await User.bulkCreate(Array.from({ length: 20 }, (_, i) => ({
    username: 'academic-' + String(i).padStart(2, '0'), profileVisibility: 'public',
    professions: [{ domainId: 'education-academia', professionId: 'professor' }],
  })));
  const first = await getDirectory({ category: 'science' });
  const second = await getDirectory({ category: 'science', page: '2' });
  expect(first.totalPages).toBe(2);
  expect(first.counts.role.professor).toBe(20);
  expect(first.profiles).toHaveLength(18);
  expect(second.profiles.map(p => p.username)).toEqual(['academic-18', 'academic-19']);
  expect(second.profiles.map(p => p.id)).not.toContain(first.profiles[0].id);
  const { body } = await request(app).get('/api/auth/users/username/academic-19/public').expect(200);
  expect(body.data.user.publicRoles[0].key).toBe('professor');
});

test('a journalist can be created and later marked former without a start date', async () => {
  const role = { kind: 'role', key: 'journalist', source: 'https://example.org/reporter' };
  const reporter = await createProfile(person.id, 'moderator', {
    firstNameEn: 'Test', lastNameEn: 'Reporter', personHistory: [role],
  });
  const directory = await getDirectory({ role: 'journalist' });
  expect(directory.profiles.find(p => p.id === reporter.id)?.first).toMatchObject({
    start: '', status: 'current', source: role.source,
  });
  await updateProfile(person.id, 'moderator', reporter.id, {
    personHistory: [{ ...role, start: '', end: '2021-12-31' }],
  });
  const { body } = await request(app).get('/api/persons/' + reporter.slug).expect(200);
  expect(body.data.profile.publicRoles[0]).toMatchObject({ start: '', status: 'former', end: '2021-12-31' });
});

test.each([
  { kind: 'activity', title: 'Event', start: '' }, { start: '', source: '' },
  { source: 'javascript:bad' }, { source: '' }, { start: '2019-02-29' }, { end: '2000-01-01' },
  { key: 'bad' }, { kind: 'unknown' }, { checked: '9999-12-01' },
])('rejects invalid public entry %j', patch => {
  expect(() => validateHistory([{ ...former, ...patch }])).toThrow();
});

test('history migration can be applied twice and rolled back', async () => {
  const db = new (require('sequelize').Sequelize)({ dialect: 'sqlite', storage: ':memory:', logging: false });
  try {
    const qi = db.getQueryInterface();
    await qi.createTable('Users', { id: { type: db.Sequelize.INTEGER, primaryKey: true } });
    await migration.up(qi, db.Sequelize);
    await migration.up(qi, db.Sequelize);
    expect(await qi.describeTable('Users')).toHaveProperty('personHistory');
    await migration.down(qi);
    expect(await qi.describeTable('Users')).not.toHaveProperty('personHistory');
  } finally { await db.close(); }
});
