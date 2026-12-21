const { sequelize, Location } = require('../src/models');
const seedEurope = require('../src/scripts/seed-europe');
const { getLocation } = require('../src/services/locationService');

beforeEach(() => sequelize.sync({ force: true }));
afterAll(() => sequelize.close());

test('a fresh Europe page lists all supported countries with names and map markers', async () => {
  await seedEurope(Location);
  const { location } = await getLocation('europe');
  expect(location.children).toHaveLength(50);
  const countries = await Location.findAll({ where: { parent_id: location.id, type: 'country' } });
  expect(new Set(countries.map(row => row.code)).size).toBe(50);
  for (const country of countries) {
    expect(country.code).toMatch(/^[A-Z]{2}$/);
    expect(country.name_local).toBeTruthy();
    expect(country.lat).toBeTruthy();
    expect(country.lng).toBeTruthy();
  }
  expect(countries).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'DE', slug: 'germany', name_local: 'Γερμανία' }),
    expect.objectContaining({ code: 'GB', slug: 'united-kingdom' }),
  ]));
});

test('preserves existing locations and serves the whole municipal path after repeated seeding', async () => {
  const world = await Location.create({ name: 'Earth', type: 'international', slug: 'earth' });
  const createCountry = (code, parent_id) => Location.create({
    name: code, type: 'country', slug: code.toLowerCase(), code, parent_id,
  });
  const cy = await Location.create({ name: 'Cyprus', slug: 'cyprus', type: 'country', parent_id: world.id });
  const italy = await Location.create({ name: 'Italy', slug: 'italy', type: 'country', parent_id: world.id });
  const gr = await createCountry('GR', null);
  const us = await createCountry('US', world.id);
  const district = await Location.create({ name: 'Nicosia', type: 'prefecture', slug: 'nicosia',
    parent_id: cy.id, lat: 35.2, map_default_zoom: 11 });
  await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: district.id });
  await seedEurope(Location);
  await seedEurope(Location);
  const europe = await Location.findOne({ where: { slug: 'europe' } });
  expect(europe.parent_id).toBe(world.id);
  expect(await Location.count({ where: { parent_id: europe.id } })).toBe(50);
  expect(await italy.reload()).toMatchObject({ parent_id: europe.id, code: 'IT', lat: 42.8 });
  expect(await cy.reload()).toMatchObject({ parent_id: europe.id, code: 'CY', map_default_zoom: 8 });
  expect((await gr.reload()).parent_id).toBe(europe.id);
  expect((await us.reload()).parent_id).toBe(world.id);
  const districts = await Location.findAll({ where: { parent_id: cy.id } });
  expect(districts).toHaveLength(6);
  expect(districts.every(row => row.lat && row.lng)).toBe(true);
  expect(await district.reload()).toMatchObject({ slug: 'nicosia', lat: 35.2, map_default_zoom: 11 });
  const { location } = await getLocation('town');
  const path = [];
  for (let row = location; row; row = row.parent) path.unshift(row.slug);
  expect(path).toEqual(['earth', 'europe', 'cyprus', 'nicosia', 'town']);
});
