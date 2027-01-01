const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Poll = sequelize.define('Poll', {
  purpose: {
    type: DataTypes.STRING(40),
    allowNull: true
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
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  type: {
    type: DataTypes.ENUM('simple', 'complex', 'binary'),
    defaultValue: 'simple',
    allowNull: false
  },
  allowUserContributions: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  // Null preserves the profile-location rule for pre-declaration local polls.
  localAudience: { type: DataTypes.STRING(12), allowNull: true },
  requireModeratorVerification: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  voteRestriction: {
    type: DataTypes.ENUM('anyone', 'authenticated', 'locals_only'),
    defaultValue: 'authenticated',
    allowNull: false
  },
  visibility: {
    type: DataTypes.ENUM('public', 'private', 'locals_only'),
    defaultValue: 'public',
    allowNull: false
  },
  resultsVisibility: {
    type: DataTypes.ENUM('always', 'after_vote', 'after_deadline'),
    defaultValue: 'always',
    allowNull: false
  },
  deadline: {
    type: DataTypes.DATE,
    allowNull: true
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
  creatorId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'Users',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  status: {
    type: DataTypes.ENUM('active', 'closed', 'archived'),
    defaultValue: 'active',
    allowNull: false
  },
  hideCreator: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  commentsEnabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    allowNull: false
  },
  commentsLocked: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  },
  useCustomColors: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false
  }
}, {
  timestamps: true,
  tableName: 'Polls'
});

module.exports = Poll;
