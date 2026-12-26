module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      async function create(table, fields, unique) {
        await query.createTable(table, {
          id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
          classroom: { type: S.STRING(24), allowNull: false },
          userId: { type: S.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
          ...fields,
          createdAt: { type: S.DATE, allowNull: false },
          updatedAt: { type: S.DATE, allowNull: false },
        }, { transaction });
        await query.addIndex(table, ['classroom', ...unique], { unique: true, transaction });
      }
      await create('CurriculumProposals', {
        title: { type: S.STRING(100), allowNull: false },
        normalized: { type: S.STRING(200), allowNull: false },
        description: { type: S.TEXT, allowNull: false },
      }, ['normalized']);
      await create('CurriculumVotes', {
        subject: { type: S.STRING(350), allowNull: false },
        choice: { type: S.STRING(12), allowNull: false },
      }, ['subject', 'userId']);
    });
  },
  async down(query) {
    await query.dropTable('CurriculumVotes');
    await query.dropTable('CurriculumProposals');
  },
};
