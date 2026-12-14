const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('OrganizationFinanceEntry', {
  organizationId: {
    type: DataTypes.INTEGER, allowNull: false,
    references: { model: 'Organizations', key: 'id' }, onDelete: 'CASCADE',
  },
  authorId: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL',
  },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  kind: { type: DataTypes.STRING(20), allowNull: false },
  amountCents: { type: DataTypes.BIGINT, allowNull: false },
  description: { type: DataTypes.STRING(300), allowNull: false },
  sourceUrl: { type: DataTypes.STRING(2048), allowNull: true },
  published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'OrganizationFinanceEntries',
  version: true,
  indexes: [
    { fields: ['organizationId', 'date'], name: 'finance_by_date' },
    { unique: true, fields: ['organizationId', 'date'], where: { kind: 'debt' }, name: 'finance_daily_debt' },
  ],
});
