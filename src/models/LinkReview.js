const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('LinkReview', {
  authorId: {
    type: DataTypes.INTEGER, allowNull: false,
    references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
  },
  approved: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  submission: DataTypes.JSON,
}, { indexes: [{ fields: ['authorId', 'approved'] }] });
