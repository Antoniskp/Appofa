'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('Users');
    if (!columns.electoralDistrictSlug) {
      await queryInterface.addColumn('Users', 'electoralDistrictSlug', {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable('Users');
    if (columns.electoralDistrictSlug) {
      await queryInterface.removeColumn('Users', 'electoralDistrictSlug');
    }
  },
};
