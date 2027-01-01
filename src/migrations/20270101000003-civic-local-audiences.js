module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      for (const table of ['CivicQuestions', 'Suggestions']) {
        await query.addColumn(table, 'localAudience', { type: S.STRING(12), allowNull: true }, { transaction });
        await query.addColumn(table, 'requireModeratorVerification', {
          type: S.BOOLEAN, allowNull: false, defaultValue: false,
        }, { transaction });
      }
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      for (const table of ['CivicQuestions', 'Suggestions']) {
        await query.removeColumn(table, 'requireModeratorVerification', { transaction });
        await query.removeColumn(table, 'localAudience', { transaction });
      }
    });
  },
};
