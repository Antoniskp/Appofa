const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('OutreachRecord', {
  kind: { type: DataTypes.STRING, allowNull: false },
  category: DataTypes.STRING,
  name: DataTypes.STRING,
  email: DataTypes.STRING,
  language: DataTypes.STRING,
  subject: DataTypes.STRING,
  body: DataTypes.TEXT,
  contactId: { type: DataTypes.INTEGER, references: { model: 'OutreachRecords', key: 'id' }, onDelete: 'SET NULL' },
  status: DataTypes.STRING,
  followUp: DataTypes.DATEONLY,
  sentAt: DataTypes.DATE,
}, { version: true });
