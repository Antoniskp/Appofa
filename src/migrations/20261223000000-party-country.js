'use strict';

module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('Organizations', 'countryCode', {
        type: S.STRING(2), allowNull: true,
      }, { transaction });
      // Only classify unlocated parties with known Greek identifiers.
      // Located parties follow the location tree unless explicitly overridden.
      const greekParties = require('../../config/politicalParties.json').parties.filter(p => p.id !== 'independent');
      await query.bulkUpdate('Organizations', { countryCode: 'GR' }, {
        type: 'party', locationId: null,
        [S.Op.or]: [
          { slug: greekParties.map(p => p.id) },
          { name: greekParties.flatMap(p => [p.name, p.nameEn]) },
        ],
      }, { transaction });
    });
  },
  async down(query) {
    await query.removeColumn('Organizations', 'countryCode');
  },
};
