const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const { types: organizationTypes } = require('../../config/organizationTypes.json');

const Organization = sequelize.define('Organization', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  name: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  slug: {
    type: DataTypes.STRING(255),
    allowNull: false,
    unique: true,
  },
  legacySlug: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  type: {
    type: DataTypes.ENUM(...organizationTypes),
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  logo: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  website: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  contactEmail: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  address: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  latitude: {
    type: DataTypes.DECIMAL(10, 7),
    allowNull: true,
  },
  longitude: {
    type: DataTypes.DECIMAL(10, 7),
    allowNull: true,
  },
  countryCode: { type: DataTypes.STRING(2), allowNull: true },
  locationId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'Locations', key: 'id' },
    onDelete: 'SET NULL',
  },
  parentId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'Organizations', key: 'id' },
    onDelete: 'SET NULL',
  },
  politicalPosition: {
    type: DataTypes.ENUM('far-left', 'left', 'center-left', 'center-right', 'right', 'far-right', 'independent'),
    allowNull: true,
    comment: 'Ideological position on the political spectrum — only applicable to type="party" organizations',
  },
  isPublic: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  isVerified: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  createdByUserId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'Users', key: 'id' },
    onDelete: 'CASCADE',
  },
}, {
  tableName: 'Organizations',
  timestamps: true,
  indexes: [
    { unique: true, fields: ['slug'], name: 'organization_slug_unique' },
    { unique: true, fields: ['legacySlug'], name: 'organization_legacy_slug_unique' },
    { fields: ['type'], name: 'organization_type_index' },
    { fields: ['locationId'], name: 'organization_location_id_index' },
    { fields: ['latitude', 'longitude'], name: 'organization_coordinates_index' },
    { fields: ['parentId'], name: 'organization_parent_id_index' },
    { fields: ['createdByUserId'], name: 'organization_created_by_user_id_index' },
  ],
});

module.exports = Organization;
