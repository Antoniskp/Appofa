const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('PartyBallot', {
  organizationId: { type: S.INTEGER, allowNull: false, references: { model: 'Organizations', key: 'id' }, onDelete: 'CASCADE' },
  districtId: { type: S.INTEGER, allowNull: false, references: { model: 'Locations', key: 'id' }, onDelete: 'RESTRICT' },
  authorId: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
  publishedById: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
  version: { type: S.INTEGER, allowNull: false },
  draft: S.JSON,
  published: S.JSON,
  publishedAt: S.DATE,
}, {
  tableName: 'PartyBallots',
  indexes: [{ unique: true, fields: ['organizationId', 'districtId'] }],
});
