const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const round = () => ({ type: DataTypes.STRING(10), primaryKey: true, allowNull: false });
const user = () => ({
  type: DataTypes.INTEGER, allowNull: false,
  references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
});

const PersonPick = sequelize.define('PersonPick', { round: round(), personId: user() });
const PersonVote = sequelize.define('PersonVote', {
  round: round(), voterId: { ...user(), primaryKey: true }, personId: user(),
}, { indexes: [{ fields: ['round', 'personId'] }] });

module.exports = { PersonPick, PersonVote };
