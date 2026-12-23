const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ProjectUpdate', {
  projectId: { type: S.INTEGER, allowNull: false, references: { model: 'MunicipalProjects', key: 'id' }, onDelete: 'CASCADE' },
  authorId: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
  revision: { type: S.INTEGER, allowNull: false },
  snapshot: { type: S.JSON, allowNull: false },
}, { updatedAt: false, indexes: [{ unique: true, fields: ['projectId', 'revision'] }] });
