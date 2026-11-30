const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('FailedSignIn', {
  maskedEmail: DataTypes.STRING(16),
  emailFingerprint: DataTypes.STRING(64),
  ip: DataTypes.STRING(45),
  method: { type: DataTypes.STRING(24), allowNull: false },
  outcome: { type: DataTypes.STRING(24), allowNull: false },
}, {
  tableName: 'FailedSignIns',
  updatedAt: false,
  indexes: [{ fields: ['createdAt'] }],
});
