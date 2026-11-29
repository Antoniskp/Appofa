'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      const options = { transaction };
      const foreignKey = (model, extra) => ({
        type: Sequelize.INTEGER, allowNull: false, references: { model, key: 'id' }, onDelete: 'CASCADE', ...extra,
      });
      await queryInterface.createTable('PlatformFeedback', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        authorId: foreignKey('Users'),
        requestId: { type: Sequelize.UUID, allowNull: false },
        type: { type: Sequelize.STRING(16), allowNull: false },
        title: { type: Sequelize.STRING(160), allowNull: false },
        details: { type: Sequelize.TEXT, allowNull: false, defaultValue: '' },
        sourcePath: { type: Sequelize.STRING(500) },
        isPrivate: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
        published: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
        status: { type: Sequelize.STRING(16), allowNull: false, defaultValue: 'pending' },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      }, options);
      await queryInterface.addIndex('PlatformFeedback', ['authorId', 'requestId'], { unique: true, ...options });
      await queryInterface.addIndex('PlatformFeedback', ['authorId', 'createdAt'], options);
      await queryInterface.addIndex('PlatformFeedback', ['published', 'createdAt'], options);
      await queryInterface.addIndex('PlatformFeedback', ['status', 'createdAt'], options);
      await queryInterface.createTable('PlatformFeedbackVotes', {
        feedbackId: foreignKey('PlatformFeedback', { primaryKey: true }),
        userId: foreignKey('Users', { primaryKey: true }),
      }, options);
      await queryInterface.addIndex('PlatformFeedbackVotes', ['userId'], options);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.dropTable('PlatformFeedbackVotes', { transaction });
      await queryInterface.dropTable('PlatformFeedback', { transaction });
    });
  },
};
