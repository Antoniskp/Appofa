'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('ProfileVoteShowcases', {
      userId: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        references: { model: 'Users', key: 'id' },
        onDelete: 'CASCADE',
      },
      revision: { type: Sequelize.UUID, allowNull: false },
      entries: { type: Sequelize.JSON, allowNull: false },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ProfileVoteShowcases');
  },
};
