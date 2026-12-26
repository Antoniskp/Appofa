const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ProjectVote', {
  projectId: { type: S.INTEGER, allowNull: false, references: { model: 'MunicipalProjects', key: 'id' }, onDelete: 'CASCADE' },
  userId: { type: S.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
  question: { type: S.STRING(16), allowNull: false },
  answer: { type: S.STRING(12), allowNull: false },
}, { indexes: [{ unique: true, fields: ['projectId', 'userId', 'question'] }] });
