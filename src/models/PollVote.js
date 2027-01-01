const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PollVote = sequelize.define('PollVote', {
  localRoles: DataTypes.SMALLINT,
  consentVersion: DataTypes.STRING(32),
  voterKey: {
    type: DataTypes.STRING(64),
    allowNull: true
  },
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  pollId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'Polls',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  optionId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'PollOptions',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'Users',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  isAuthenticated: {
    type: DataTypes.BOOLEAN,
    allowNull: false
  },
  sessionId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  ipAddress: {
    type: DataTypes.STRING,
    allowNull: true
  },
  userAgent: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  identityVisibility: {
    type: DataTypes.ENUM('anonymous', 'public'),
    allowNull: false,
    defaultValue: 'anonymous'
  }
}, {
  timestamps: true,
  tableName: 'PollVotes',
  indexes: [
    { unique: true, fields: ['pollId', 'voterKey'], name: 'unique_verified_identity_per_poll' },
    {
      unique: true,
      fields: ['pollId', 'userId'],
      name: 'unique_user_vote_per_poll',
      where: {
        userId: {
          [sequelize.Sequelize.Op.ne]: null
        }
      }
    },
    { fields: ['sessionId', 'pollId'], name: 'poll_guest_session_lookup' }
  ]
});

module.exports = PollVote;
