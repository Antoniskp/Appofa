const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('MunicipalProject', {
  locationId: { type: S.INTEGER, allowNull: false, references: { model: 'Locations', key: 'id' }, onDelete: 'CASCADE' },
  isPublished: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
  revision: { type: S.INTEGER, allowNull: false, defaultValue: 1 },
  current: { type: S.JSON, allowNull: false },
}, { indexes: [{ fields: ['locationId', 'isPublished'] }] });
