const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('SignInAttempt', {
  id: { type: DataTypes.STRING(64), primaryKey: true },
  method: { type: DataTypes.STRING(12), allowNull: false },
  outcome: { type: DataTypes.STRING(12), allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
}, {
  tableName: 'SignInAttempts',
  updatedAt: false,
  indexes: [{ fields: ['createdAt'] }],
});
