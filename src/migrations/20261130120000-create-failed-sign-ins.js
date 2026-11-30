'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('FailedSignIns', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        maskedEmail: { type: Sequelize.STRING(16) },
        emailFingerprint: { type: Sequelize.STRING(64) },
        ip: { type: Sequelize.STRING(45) },
        method: { type: Sequelize.STRING(24), allowNull: false },
        outcome: { type: Sequelize.STRING(24), allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('FailedSignIns', ['createdAt'], { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('FailedSignIns');
  },
};
