module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('Polls', 'localAudience', { type: S.STRING(12), allowNull: true }, { transaction });
      await query.addColumn('Polls', 'requireModeratorVerification', {
        type: S.BOOLEAN, allowNull: false, defaultValue: false,
      }, { transaction });
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.removeColumn('Polls', 'requireModeratorVerification', { transaction });
      await query.removeColumn('Polls', 'localAudience', { transaction });
    });
  },
};
