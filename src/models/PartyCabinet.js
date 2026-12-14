const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Each save is a snapshot. A private edit never replaces the last public cabinet.
module.exports = sequelize.define('PartyCabinet', {
  organizationId: {
    type: DataTypes.INTEGER, allowNull: false,
    references: { model: 'Organizations', key: 'id' }, onDelete: 'CASCADE',
  },
  authorId: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL',
  },
  picks: { type: DataTypes.JSON, allowNull: false },
  published: { type: DataTypes.BOOLEAN, allowNull: false },
}, {
  tableName: 'PartyCabinets', updatedAt: false,
  indexes: [{ fields: ['organizationId', 'published', 'id'] }],
});
