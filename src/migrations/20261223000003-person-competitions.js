'use strict';

module.exports = {
  async up(query, S) {
    const user = () => ({
      type: S.INTEGER, allowNull: false,
      references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
    });
    const fields = () => ({
      round: { type: S.STRING(10), primaryKey: true, allowNull: false },
      personId: user(),
      createdAt: { type: S.DATE, allowNull: false },
      updatedAt: { type: S.DATE, allowNull: false },
    });
    await query.sequelize.transaction(async transaction => {
      await query.createTable('PersonPicks', fields(), { transaction });
      await query.createTable('PersonVotes', {
        ...fields(), voterId: { ...user(), primaryKey: true },
      }, { transaction });
      await query.addIndex('PersonVotes', ['round', 'personId'], { transaction });
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.dropTable('PersonVotes', { transaction });
      await query.dropTable('PersonPicks', { transaction });
    });
  },
};
