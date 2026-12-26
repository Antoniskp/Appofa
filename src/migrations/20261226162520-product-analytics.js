'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.createTable('ProductVisits', {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        browserKey: { type: Sequelize.STRING(64), allowNull: false },
        userId: {
          type: Sequelize.INTEGER, allowNull: true,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
        },
        createdAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('ProductVisits', ['createdAt'], { name: 'product_visits_created_at', transaction });
      await queryInterface.addIndex('ProductVisits', ['browserKey', 'createdAt'], { name: 'product_visits_browser_time', transaction });
      await queryInterface.addIndex('ProductVisits', ['userId', 'createdAt'], { name: 'product_visits_user_time', transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('ProductVisits');
  },
};
