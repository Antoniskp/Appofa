'use strict';

const { Op } = require('sequelize');
const greekMPs = require('../data/currentParliamentaryAssignments')
  .flatMap(row => [row.profileSlug, row.previousProfileSlug]).filter(Boolean);
const { Location } = require('../models');
const { getDescendantLocationIds } = require('./locationUtils');

// An explicit political country takes precedence over geographic evidence.
// Unclassified records stay available through the unfiltered directory.
async function countryCondition(code, party = false) {
  if (code !== 'GR' && code !== 'CY' && code !== 'RO') return null;
  const country = await Location.findOne({ where: { type: 'country', code }, attributes: ['id'] });
  const choices = [{ countryCode: code }];
  if (!party && code === 'GR') {
    choices.push({ countryCode: null, constituencyId: null, homeLocationId: null, slug: greekMPs });
  }
  if (country) {
    const ids = await getDescendantLocationIds(country.id, true);
    if (party) {
      choices.push({ countryCode: null, locationId: ids });
    } else {
      choices.push({ countryCode: null, constituencyId: ids },
        { countryCode: null, constituencyId: null, homeLocationId: ids });
    }
  }
  return { [Op.or]: choices };
}

module.exports = { countryCondition };
