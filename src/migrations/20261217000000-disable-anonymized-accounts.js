'use strict';

const { anonymizeAccount } = require('../utils/anonymizeAccount');

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      const columns = await queryInterface.describeTable('Users', { transaction });
      if (!columns.disabledAt) {
        await queryInterface.addColumn('Users', 'disabledAt', { type: Sequelize.DATE, allowNull: true }, { transaction });
      }
      // Only match the exact identifiers and flags written by the old deletion flow.
      const [legacy] = await queryInterface.sequelize.query(
        `SELECT id FROM "Users" WHERE "disabledAt" IS NULL AND "profileVisibility" = 'hidden'
         AND role = 'viewer' AND password IS NULL AND username = 'deleted-user-' || id
         AND email = 'deleted-user-' || id || '@deleted.invalid'`, { transaction });
      for (const { id } of legacy) await anonymizeAccount(queryInterface, id, transaction);
    });
  },

  async down(queryInterface) {
    // Removed personal information cannot be restored by a schema rollback.
    if ((await queryInterface.describeTable('Users')).disabledAt) await queryInterface.removeColumn('Users', 'disabledAt');
  },
};
