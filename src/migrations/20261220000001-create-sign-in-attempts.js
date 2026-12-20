'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('SignInAttempts', {
      id: { type: Sequelize.STRING(64), primaryKey: true, allowNull: false },
      method: { type: Sequelize.STRING(12), allowNull: false },
      outcome: { type: Sequelize.STRING(12), allowNull: false },
      expiresAt: { type: Sequelize.DATE, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('SignInAttempts', ['createdAt']);
  },
  async down(queryInterface) {
    await queryInterface.dropTable('SignInAttempts');
  },
};
