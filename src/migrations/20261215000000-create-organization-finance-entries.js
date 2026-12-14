'use strict';

const table = 'OrganizationFinanceEntries';

module.exports = {
  async up(queryInterface, S) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.createTable(table, {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        organizationId: { type: S.INTEGER, allowNull: false, references: { model: 'Organizations', key: 'id' }, onDelete: 'CASCADE' },
        authorId: { type: S.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
        date: { type: S.DATEONLY, allowNull: false },
        kind: { type: S.STRING(20), allowNull: false },
        amountCents: { type: S.BIGINT, allowNull: false },
        description: { type: S.STRING(300), allowNull: false },
        sourceUrl: { type: S.STRING(2048), allowNull: true },
        published: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
        version: { type: S.INTEGER, allowNull: false, defaultValue: 0 },
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex(table, ['organizationId', 'date'], { name: 'finance_by_date', transaction });
      await queryInterface.addIndex(table, ['organizationId', 'date'], {
        name: 'finance_daily_debt', unique: true, where: { kind: 'debt' }, transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable(table);
  },
};
