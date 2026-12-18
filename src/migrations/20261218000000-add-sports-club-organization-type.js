'use strict';

module.exports = {
  async up(queryInterface) {
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(
        `ALTER TYPE "enum_Organizations_type" ADD VALUE IF NOT EXISTS 'sports_club';`
      );
    }
  },

  async down() {
    // PostgreSQL cannot drop a single enum value. Keep existing clubs intact.
  },
};
