const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('CommentFile', {
  commentId: { type: S.INTEGER, allowNull: false, references: { model: 'Comments', key: 'id' }, onDelete: 'CASCADE' },
  slot: { type: S.INTEGER, allowNull: false },
  data: { type: S.BLOB, allowNull: false },
}, { timestamps: false, indexes: [{ unique: true, fields: ['commentId', 'slot'] }] });
