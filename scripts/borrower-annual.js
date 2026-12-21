// Run once per closed agreement year. Review the aggregate-only file before publishing.
const fs = require('node:fs');
const Membership = require('../src/models/BorrowerMembership');
const { annualSummary } = require('../src/services/borrowerObservatory');
const path = require.resolve('../lib/borrowers/annual.json');

async function generate(year) {
  const previous = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (previous.some(row => row.year === year)) throw new Error('Year already published');
  const rows = await Membership.findAll({ attributes: ['servicer', 'band', 'publication'] });
  const results = annualSummary(rows, year);
  if (!results.length) return console.log('No publishable distributions');
  fs.writeFileSync(path, JSON.stringify([...results, ...previous], null, 2) + '\n');
}

generate(Number(process.argv[2])).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => Membership.sequelize.close());
