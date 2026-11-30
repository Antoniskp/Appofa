'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('Users');
    if (!columns.registrationAreaPending) {
      await queryInterface.addColumn('Users', 'registrationAreaPending', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(`ALTER TYPE "enum_Notifications_type" ADD VALUE IF NOT EXISTS 'user_registered'`);
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Users', 'registrationAreaPending');
  },
};
