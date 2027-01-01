const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Suggestion = sequelize.define('Suggestion', {
  legislation: DataTypes.JSON,
  supportRevision: DataTypes.UUID,
  photos: { type: DataTypes.JSON, allowNull: true },
  recipientKey: {
    type: DataTypes.STRING(80),
    allowNull: true,
  },
  recipient: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  progress: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      len: [5, 200]
    }
  },
  body: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  type: {
    type: DataTypes.ENUM('idea', 'problem', 'problem_request', 'location_suggestion', 'legislative_initiative'),
    defaultValue: 'idea',
    allowNull: false
  },
  locationId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'Locations',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  organizationId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'Organizations',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  isOfficialPost: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  officialPostScope: {
    type: DataTypes.STRING(20),
    allowNull: true
  },
  authorId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'Users',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  status: {
    type: DataTypes.ENUM('open', 'under_review', 'implemented', 'rejected'),
    defaultValue: 'open',
    allowNull: false
  },
  hideCreator: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  visibility: {
    type: DataTypes.ENUM('public', 'private', 'locals_only'),
    defaultValue: 'public',
    allowNull: false
  },
  localAudience: { type: DataTypes.STRING(12), allowNull: true },
  requireModeratorVerification: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  voteRestriction: {
    type: DataTypes.ENUM('authenticated', 'locals_only'),
    defaultValue: 'authenticated',
    allowNull: false
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  mapLat: {
    type: DataTypes.DECIMAL(10, 7),
    allowNull: true
  },
  mapLng: {
    type: DataTypes.DECIMAL(10, 7),
    allowNull: true
  },
  mapIssueType: {
    type: DataTypes.STRING(40),
    allowNull: true
  },
  partyId: {
    type: DataTypes.STRING(50),
    allowNull: true
  }
}, {
  timestamps: true,
  tableName: 'Suggestions',
  indexes: [
    { fields: ['authorId'] },
    { fields: ['locationId'] },
    { fields: ['status'] },
    { fields: ['type'] },
    { fields: ['mapIssueType'] },
    { fields: ['createdAt'] }
  ]
});

module.exports = Suggestion;
