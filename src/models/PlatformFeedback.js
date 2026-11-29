const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const { types, statuses, limits } = require('../../config/platformFeedback.json');

const PlatformFeedback = sequelize.define('PlatformFeedback', {
  authorId: {
    type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
  },
  requestId: { type: DataTypes.UUID, allowNull: false },
  type: { type: DataTypes.STRING(16), allowNull: false, validate: { isIn: [types] } },
  title: { type: DataTypes.STRING(limits.title), allowNull: false },
  details: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  sourcePath: { type: DataTypes.STRING(limits.sourcePath) },
  isPrivate: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending', validate: { isIn: [statuses] } },
}, {
  tableName: 'PlatformFeedback',
  indexes: [
    { unique: true, fields: ['authorId', 'requestId'] },
    { fields: ['authorId', 'createdAt'] },
    { fields: ['published', 'createdAt'] },
    { fields: ['status', 'createdAt'] },
  ],
});

const PlatformFeedbackVote = sequelize.define('PlatformFeedbackVote', {
  feedbackId: {
    type: DataTypes.INTEGER, primaryKey: true, references: { model: PlatformFeedback, key: 'id' }, onDelete: 'CASCADE',
  },
  userId: {
    type: DataTypes.INTEGER, primaryKey: true, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
  },
}, { timestamps: false, indexes: [{ fields: ['userId'] }] });

module.exports = { PlatformFeedback, PlatformFeedbackVote };
