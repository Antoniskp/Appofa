const { groups, bands, categories } = require('../../lib/borrowers.json');

function validPublication(value) {
  return value && value.consent === true && Object.keys(value).length === 5 &&
    Number.isInteger(value.year) && value.year >= 2000 && value.year <= new Date().getUTCFullYear() &&
    Object.entries(categories).every(([key, options]) =>
      Number.isInteger(value[key]) && value[key] >= 0 && value[key] < options.length);
}

// Offline only. One row per account and servicer (membership primary key).
// Withhold an entire distribution if a small bucket could be inferred by subtraction.
function annualSummary(rows, year) {
  if (!Number.isInteger(year) || year >= new Date().getUTCFullYear()) throw new Error('Expected a closed year');
  const results = [];
  for (const servicer of groups) {
    const sample = rows.filter(row => row.servicer === servicer && validPublication(row.publication) &&
      row.publication.year === year && Number.isInteger(row.band) && bands[row.band]);
    if (sample.length < 20) continue;
    const distributions = {};
    for (const [field, labels] of Object.entries({ band: bands, ...categories })) {
      const counts = labels.map(() => 0);
      for (const row of sample) counts[field === 'band' ? row.band : row.publication[field]]++;
      if (counts.filter(Boolean).length >= 2 && counts.every(n => !n || n >= 5)) distributions[field] = counts;
    }
    if (distributions.band) results.push({ year, servicer, sample: sample.length, distributions });
  }
  return results;
}

module.exports = { validPublication, annualSummary };
