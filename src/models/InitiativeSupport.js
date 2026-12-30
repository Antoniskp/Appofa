const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('InitiativeSupport', {
  suggestionId: {
    type: DataTypes.INTEGER, primaryKey: true,
    references: { model: 'Suggestions', key: 'id' }, onDelete: 'CASCADE',
  },
  userId: {
    type: DataTypes.INTEGER, primaryKey: true,
    references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
  },
  revision: { type: DataTypes.UUID, allowNull: false },
}, { tableName: 'InitiativeSupports', indexes: [{ fields: ['suggestionId', 'revision'] }] });
