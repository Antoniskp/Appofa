const request = require('supertest');
const app = require('../src/index');
const { sequelize, User, Location, Organization } = require('../src/models');

beforeAll(async () => {
  await sequelize.sync({ force: true });
  const creator = await User.create({ username: 'owner' });
  const cy = await Location.create({ type: 'country', slug: 'cy', name: 'Cyprus', code: 'CY' });
  const city = await Location.create({ type: 'municipality', slug: 'city', name: 'City', parent_id: cy.id });
  for (const [slug, countryCode, locationId] of [['greek', 'GR', city.id], ['local', null, city.id],
    ['romanian', 'RO', null], ['cypriot', 'CY', null], ['unknown', null, null]]) {
    await User.create({ slug, countryCode, homeLocationId: locationId, firstNameNative: 'Sample', claimStatus: 'unclaimed' });
    await Organization.create({ slug, countryCode, locationId, type: 'party', name: 'Sample ' + slug, createdByUserId: creator.id });
  }
});

afterAll(() => sequelize.close());

test.each([['GR', ['greek']], ['CY', ['cypriot', 'local']], ['RO', ['romanian']], ['ALL', ['cypriot', 'greek', 'local', 'romanian', 'unknown']]])(
  '%s filters people and parties before pagination, with explicit country taking precedence', async (countryCode, expected) => {
    const query = { countryCode, search: 'Sample' };
    const directory = await request(app).get('/api/auth/users/directory').query({ ...query, limit: 1 }).expect(200);
    expect(directory.body.data.totalPages).toBe(expected.length);
    const people = await request(app).get('/api/persons/search').query(query).expect(200);
    expect(people.body.data.users.map(p => p.slug).sort()).toEqual(expected);
    const combined = await request(app).get('/api/persons/unified-search').query(query).expect(200);
    expect(combined.body.data.results.map(p => p.slug).sort()).toEqual(expected);
    const parties = await request(app).get('/api/organizations').query({ ...query, type: 'party', publicOnly: true }).expect(200);
    expect(parties.body.data.organizations.map(p => p.slug).sort()).toEqual(expected);
    expect(parties.body.data.pagination.totalItems).toBe(expected.length);
  });
