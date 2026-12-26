const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Optional first-party analytics; do not add IP, UA, page path, or vote choices.
module.exports = sequelize.define('ProductVisit', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  browserKey: { type: DataTypes.STRING(64), allowNull: false },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'Users', key: 'id' },
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  },
}, {
  tableName: 'ProductVisits',
  timestamps: true,
  updatedAt: false,
  indexes: [
    { fields: ['createdAt'], name: 'product_visits_created_at' },
    { fields: ['browserKey', 'createdAt'], name: 'product_visits_browser_time' },
    { fields: ['userId', 'createdAt'], name: 'product_visits_user_time' },
  ],
});
