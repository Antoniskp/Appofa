const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('BorrowerMembership', {
  userId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
  servicer: { type: DataTypes.STRING(32), primaryKey: true },
  priority: DataTypes.STRING(32),
  publication: DataTypes.JSON,
  band: DataTypes.INTEGER,
}, { timestamps: false, tableName: 'BorrowerMemberships' });
