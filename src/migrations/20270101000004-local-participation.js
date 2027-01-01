module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('MunicipalDeclarations', 'candidateOptIn', {
        type: S.BOOLEAN, allowNull: false, defaultValue: false,
      }, { transaction });
      await query.addColumn('PollVotes', 'localRoles', { type: S.SMALLINT, allowNull: true }, { transaction });
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.removeColumn('PollVotes', 'localRoles', { transaction });
      await query.removeColumn('MunicipalDeclarations', 'candidateOptIn', { transaction });
    });
  },
};
