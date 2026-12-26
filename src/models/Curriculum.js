const { DataTypes: T } = require('sequelize');
const sequelize = require('../config/database');

function sharedFields() {
  return {
    classroom: { type: T.STRING(24), allowNull: false },
    userId: { type: T.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
  };
}

const CurriculumProposal = sequelize.define('CurriculumProposal', {
  ...sharedFields(),
  title: { type: T.STRING(100), allowNull: false },
  normalized: { type: T.STRING(200), allowNull: false },
  description: { type: T.TEXT, allowNull: false },
}, { indexes: [{ unique: true, fields: ['classroom', 'normalized'] }] });

const CurriculumVote = sequelize.define('CurriculumVote', {
  ...sharedFields(),
  subject: { type: T.STRING(350), allowNull: false },
  choice: { type: T.STRING(12), allowNull: false },
}, { indexes: [{ unique: true, fields: ['classroom', 'subject', 'userId'] }] });

module.exports = { CurriculumProposal, CurriculumVote };
