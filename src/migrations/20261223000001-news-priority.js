'use strict';

module.exports = {
  async up(query, Sequelize) {
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('Articles', 'newsPriority', {
        type: Sequelize.STRING(12), allowNull: false, defaultValue: 'normal',
      }, { transaction });
      for (const column of ['priorityUntil', 'prioritySetAt']) {
        await query.addColumn('Articles', column, { type: Sequelize.DATE, allowNull: true }, { transaction });
      }
      await query.addIndex('Articles', ['newsPriority', 'priorityUntil'], { transaction });
    });
  },

  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.removeIndex('Articles', ['newsPriority', 'priorityUntil'], { transaction });
      for (const column of ['newsPriority', 'priorityUntil', 'prioritySetAt']) {
        await query.removeColumn('Articles', column, { transaction });
      }
    });
  },
};
