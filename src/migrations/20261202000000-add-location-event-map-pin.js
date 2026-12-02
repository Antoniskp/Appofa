'use strict';

module.exports = {
  async up(query, Sequelize) {
    await query.sequelize.transaction(async transaction => {
      for (const column of ['mapLat', 'mapLng']) {
        await query.addColumn('LocationEvents', column, { type: Sequelize.DOUBLE, allowNull: true }, { transaction });
      }
    });
  },

  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.removeColumn('LocationEvents', 'mapLat', { transaction });
      await query.removeColumn('LocationEvents', 'mapLng', { transaction });
    });
  },
};
