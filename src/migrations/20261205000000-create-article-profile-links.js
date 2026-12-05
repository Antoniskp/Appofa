'use strict';

const links = [
  ['ArticlePeople', 'personId', 'Users'],
  ['ArticleOrganizations', 'organizationId', 'Organizations'],
];

module.exports = {
  async up(queryInterface, Sequelize) {
    const foreignKey = (model) => ({
      type: Sequelize.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: { model, key: 'id' },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    });

    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const [table, column, target] of links) {
        await queryInterface.createTable(table, {
          articleId: foreignKey('Articles'),
          [column]: foreignKey(target),
        }, { transaction });
        await queryInterface.addIndex(table, [column, 'articleId'], { transaction });
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const [table] of links) {
        await queryInterface.dropTable(table, { transaction });
      }
    });
  },
};
