'use strict';

module.exports = {
  async up(queryInterface) {
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(
        'ALTER TYPE "enum_Users_role" ADD VALUE IF NOT EXISTS \'regional_admin\''
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.bulkUpdate('Users', { role: 'viewer' }, { role: 'regional_admin' }, { transaction });
      await queryInterface.bulkDelete('UserLocationRoles', { roleKey: 'regional_admin' }, { transaction });
    });
    // Keep the unused PostgreSQL enum value so rolling back does not rewrite Users.
  },
};
