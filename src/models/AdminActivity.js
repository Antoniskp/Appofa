const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('AdminActivity', {
  actorId: { type: DataTypes.INTEGER, allowNull: false },
  actorUsername: { type: DataTypes.STRING(50), allowNull: true },
  action: { type: DataTypes.STRING(40), allowNull: false },
  targetId: { type: DataTypes.INTEGER, allowNull: true },
  details: { type: DataTypes.JSON, allowNull: false },
}, {
  tableName: 'AdminActivities',
  updatedAt: false,
  indexes: [{ fields: ['createdAt', 'id'] }, { fields: ['action', 'createdAt'] }],
});
