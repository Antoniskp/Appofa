// District marker coordinates are approximate, not administrative boundaries.
const districts = [
  ['Nicosia', 'Λευκωσία', 'CY-01', 35.17, 33.36],
  ['Limassol', 'Λεμεσός', 'CY-02', 34.68, 33.04],
  ['Larnaca', 'Λάρνακα', 'CY-03', 34.92, 33.63],
  ['Famagusta', 'Αμμόχωστος', 'CY-04', 35.12, 33.94],
  ['Paphos', 'Πάφος', 'CY-05', 34.77, 32.42],
  ['Kyrenia', 'Κερύνεια', 'CY-06', 35.34, 33.32],
];

// Geographic grouping for navigation, independent of EU membership.
const europeanCodes = new Set((
  'AD AL AM AT AZ BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GE GR HR HU IE IS IT LI LT LU LV ' +
  'MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM TR UA VA XK'
).split(' '));

// Existing country pages can predate ISO codes and map coordinates.
const countryDefaults = {
  albania: { code: 'AL', lat: 41.15, lng: 20.17 },
  greece: { code: 'GR', lat: 39.0742, lng: 21.8243 },
  italy: { code: 'IT', lat: 42.8, lng: 12.5 },
  romania: { code: 'RO', lat: 45.94, lng: 24.97 },
};

async function seedEurope(Location) {
  return Location.sequelize.transaction(async transaction => {
    async function fillMissing(row, values) {
      const missing = Object.entries(values).filter(([key]) => row[key] == null || row[key] === '');
      if (missing.length) await row.update(Object.fromEntries(missing), { transaction });
      return row;
    }

    if (Location.sequelize.getDialect() === 'postgres') {
      await Location.sequelize.query('LOCK TABLE "Locations" IN SHARE ROW EXCLUSIVE MODE', { transaction });
    }
    const regions = await Location.findAll({ where: { type: 'international' }, transaction });
    const rootSlugs = ['earth', 'world', 'international'];
    const root = rootSlugs.map(slug => regions.find(r => r.slug === slug)).find(Boolean);
    const worldFields = { lat: 20, lng: 0, map_default_zoom: 2 };
    const world = root ? await fillMissing(root, worldFields) : await Location.create({
      type: 'international', name: 'Earth', name_local: 'Γη', slug: 'earth', ...worldFields,
    }, { transaction });
    if (world.parent_id != null) throw new Error('Expected a top-level world location');
    const region = regions.find(r => r.slug === 'europe' || r.name === 'Europe' || r.name_local === 'Ευρώπη');
    const europeFields = { name_local: 'Ευρώπη', lat: 51, lng: 15, map_default_zoom: 4,
      bounding_box: { north: 71, south: 34, west: -25, east: 45 }, parent_id: world.id };
    if (region && (region.id === world.id || (region.parent_id != null && region.parent_id !== world.id))) {
      throw new Error('Check the existing Europe parent before seeding');
    }
    const europe = region ? await fillMissing(region, europeFields) : await Location.create({
      type: 'international', name: 'Europe', slug: 'europe', ...europeFields,
    }, { transaction });
    const countries = await Location.findAll({ where: { type: 'country' }, transaction });
    const country = countries.find(row => row.code === 'CY' || row.slug === 'cyprus'
      || row.name === 'Cyprus' || row.name_local === 'Κύπρος');
    const defaults = { lat: 35.05, lng: 33.25, map_default_zoom: 8, name_local: 'Κύπρος', code: 'CY' };
    const cyprus = country ? await fillMissing(country, defaults) : await Location.create({
      type: 'country', slug: 'cyprus', name: 'Cyprus', ...defaults,
    }, { transaction });
    const roots = new Set(regions.filter(r => rootSlugs.includes(r.slug) && !r.parent_id).map(r => r.id));
    for (const row of new Set([...countries, cyprus])) {
      if (row.parent_id != null && row.parent_id !== europe.id && !roots.has(row.parent_id)) continue;
      if (Object.hasOwn(countryDefaults, row.slug)) await fillMissing(row, countryDefaults[row.slug]);
      if (row.parent_id !== europe.id && (row === cyprus || europeanCodes.has(row.code?.toUpperCase()))) {
        await row.update({ parent_id: europe.id }, { transaction });
      }
    }
    const where = { type: 'prefecture', parent_id: cyprus.id };
    const existing = await Location.findAll({ where, transaction });
    for (const [name, local, code, lat, lng] of districts) {
      const slug = name === 'Larnaca' ? 'larnaka' : name.toLowerCase();
      const row = existing.find(item => item.code === code || item.slug === slug ||
        item.name.replace(/ District$/i, '') === name || item.name_local?.replace(/^Επαρχία /, '') === local);
      const fields = { code, lat, lng, name_local: local };
      if (row) await fillMissing(row, fields);
      else await Location.create({ ...where, ...fields, name, slug: 'cy-' + slug }, { transaction });
    }
  });
}

module.exports = seedEurope;

if (require.main === module) {
  const { Location, sequelize } = require('../models');
  seedEurope(Location)
    .then(() => console.log('Europe and Cyprus locations ready.'))
    .catch(error => { console.error(error); process.exitCode = 1; })
    .finally(() => sequelize.close());
}
