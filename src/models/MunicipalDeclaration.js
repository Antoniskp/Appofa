const { DataTypes: S } = require('sequelize');
const sequelize = require('../config/database');

// A null slot retains a past decision without occupying the current or change slot.
module.exports = sequelize.define('MunicipalDeclaration', {
  id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
  userId: { type: S.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
  locationId: { type: S.INTEGER, allowNull: false, references: { model: 'Locations', key: 'id' }, onDelete: 'RESTRICT' },
  kind: { type: S.STRING(12), allowNull: false },
  slot: S.STRING(12),
  candidateOptIn: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
  status: { type: S.STRING(16), allowNull: false },
  declaredAt: { type: S.DATE, allowNull: false },
  requestedAt: S.DATE,
  reviewedAt: S.DATE,
  reviewerId: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
  method: S.STRING(32),
  revokedAt: S.DATE,
  revokedBy: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
  archivedAt: S.DATE,
}, {
  timestamps: false,
  indexes: [
    { unique: true, fields: ['userId', 'kind', 'slot'] },
    { fields: ['status', 'locationId'] },
  ],
});
