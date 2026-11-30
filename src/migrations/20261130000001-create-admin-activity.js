'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      const options = { transaction };
      await queryInterface.createTable('AdminActivities', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        actorId: { type: Sequelize.INTEGER, allowNull: false },
        actorUsername: { type: Sequelize.STRING(50), allowNull: true },
        action: { type: Sequelize.STRING(40), allowNull: false },
        targetId: { type: Sequelize.INTEGER, allowNull: true },
        details: { type: Sequelize.JSON, allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
      }, options);
      await queryInterface.addIndex('AdminActivities', ['createdAt', 'id'], options);
      await queryInterface.addIndex('AdminActivities', ['action', 'createdAt'], options);
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('AdminActivities');
  },
};
