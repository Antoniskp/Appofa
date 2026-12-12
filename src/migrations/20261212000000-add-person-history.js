'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('Users');
    if (!columns.personHistory) {
      await queryInterface.addColumn('Users', 'personHistory', { type: Sequelize.JSON, allowNull: true });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('Users');
    if (columns.personHistory) await queryInterface.removeColumn('Users', 'personHistory');
  },
};
