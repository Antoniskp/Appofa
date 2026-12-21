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
// Approximate markers based on https://developers.google.com/public-data/docs/canonical/countries_csv
// Keep the app's established marker positions for Greece, Italy and Cyprus.
const europeanCountries = [
  ['AD', 'Andorra', 'Ανδόρα', 42.55, 1.6],
  ['AL', 'Albania', 'Αλβανία', 41.15, 20.17],
  ['AM', 'Armenia', 'Αρμενία', 40.07, 45.04],
  ['AT', 'Austria', 'Αυστρία', 47.52, 14.55],
  ['AZ', 'Azerbaijan', 'Αζερμπαϊτζάν', 40.14, 47.58],
  ['BA', 'Bosnia and Herzegovina', 'Βοσνία και Ερζεγοβίνη', 43.92, 17.68],
  ['BE', 'Belgium', 'Βέλγιο', 50.5, 4.47],
  ['BG', 'Bulgaria', 'Βουλγαρία', 42.73, 25.49],
  ['BY', 'Belarus', 'Λευκορωσία', 53.71, 27.95],
  ['CH', 'Switzerland', 'Ελβετία', 46.82, 8.23],
  ['CY', 'Cyprus', 'Κύπρος', 35.05, 33.25],
  ['CZ', 'Czechia', 'Τσεχία', 49.82, 15.47],
  ['DE', 'Germany', 'Γερμανία', 51.17, 10.45],
  ['DK', 'Denmark', 'Δανία', 56.26, 9.5],
  ['EE', 'Estonia', 'Εσθονία', 58.6, 25.01],
  ['ES', 'Spain', 'Ισπανία', 40.46, -3.75],
  ['FI', 'Finland', 'Φινλανδία', 61.92, 25.75],
  ['FR', 'France', 'Γαλλία', 46.23, 2.21],
  ['GB', 'United Kingdom', 'Ηνωμένο Βασίλειο', 55.38, -3.44],
  ['GE', 'Georgia', 'Γεωργία', 42.32, 43.36],
  ['GR', 'Greece', 'Ελλάδα', 39.0742, 21.8243],
  ['HR', 'Croatia', 'Κροατία', 45.1, 15.2],
  ['HU', 'Hungary', 'Ουγγαρία', 47.16, 19.5],
  ['IE', 'Ireland', 'Ιρλανδία', 53.41, -8.24],
  ['IS', 'Iceland', 'Ισλανδία', 64.96, -19.02],
  ['IT', 'Italy', 'Ιταλία', 42.8, 12.5],
  ['LI', 'Liechtenstein', 'Λιχτενστάιν', 47.17, 9.56],
  ['LT', 'Lithuania', 'Λιθουανία', 55.17, 23.88],
  ['LU', 'Luxembourg', 'Λουξεμβούργο', 49.82, 6.13],
  ['LV', 'Latvia', 'Λετονία', 56.88, 24.6],
  ['MC', 'Monaco', 'Μονακό', 43.75, 7.41],
  ['MD', 'Moldova', 'Μολδαβία', 47.41, 28.37],
  ['ME', 'Montenegro', 'Μαυροβούνιο', 42.71, 19.37],
  ['MK', 'North Macedonia', 'Βόρεια Μακεδονία', 41.61, 21.75],
  ['MT', 'Malta', 'Μάλτα', 35.94, 14.38],
  ['NL', 'Netherlands', 'Ολλανδία', 52.13, 5.29],
  ['NO', 'Norway', 'Νορβηγία', 60.47, 8.47],
  ['PL', 'Poland', 'Πολωνία', 51.92, 19.15],
  ['PT', 'Portugal', 'Πορτογαλία', 39.4, -8.22],
  ['RO', 'Romania', 'Ρουμανία', 45.94, 24.97],
  ['RS', 'Serbia', 'Σερβία', 44.02, 21.01],
  ['RU', 'Russia', 'Ρωσία', 61.52, 105.32],
  ['SE', 'Sweden', 'Σουηδία', 60.13, 18.64],
  ['SI', 'Slovenia', 'Σλοβενία', 46.15, 15],
  ['SK', 'Slovakia', 'Σλοβακία', 48.67, 19.7],
  ['SM', 'San Marino', 'Άγιος Μαρίνος', 43.94, 12.46],
  ['TR', 'Turkey', 'Τουρκία', 38.96, 35.24],
  ['UA', 'Ukraine', 'Ουκρανία', 48.38, 31.17],
  ['VA', 'Vatican City', 'Βατικανό', 41.903, 12.453],
  ['XK', 'Kosovo', 'Κόσοβο', 42.6, 20.9],
];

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
    const roots = new Set(regions.filter(r => rootSlugs.includes(r.slug) && !r.parent_id).map(r => r.id));
    let cyprus;
    for (const [code, name, name_local, lat, lng] of europeanCountries) {
      const slug = name.toLowerCase().replaceAll(' ', '-');
      const fields = { code, name_local, lat, lng };
      if (code === 'CY') fields.map_default_zoom = 8;
      let country = countries.find(row => row.code?.toUpperCase() === code)
        || countries.find(row => row.slug === slug || row.name === name || row.name_local === name_local);
      if (!country) {
        country = await Location.create({
          type: 'country', slug, name, parent_id: europe.id, ...fields,
        }, { transaction });
      } else if (country.parent_id == null || country.parent_id === europe.id || roots.has(country.parent_id)) {
        await fillMissing(country, fields);
        if (country.parent_id !== europe.id) await country.update({ parent_id: europe.id }, { transaction });
      }
      if (code === 'CY') cyprus = country;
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
