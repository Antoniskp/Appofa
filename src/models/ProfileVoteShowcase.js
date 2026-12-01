const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ProfileVoteShowcase', {
  userId: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    references: { model: 'Users', key: 'id' },
    onDelete: 'CASCADE',
  },
  revision: { type: DataTypes.UUID, allowNull: false },
  entries: { type: DataTypes.JSON, allowNull: false },
}, { tableName: 'ProfileVoteShowcases', timestamps: false });
