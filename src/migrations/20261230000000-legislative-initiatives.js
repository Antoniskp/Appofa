module.exports = {
  async up(query, S) {
    if (query.sequelize.getDialect() === 'postgres') {
      await query.sequelize.query(`ALTER TYPE "enum_Suggestions_type" ADD VALUE IF NOT EXISTS 'legislative_initiative'`);
    }
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('Suggestions', 'legislation', S.JSON, { transaction });
      await query.addColumn('Suggestions', 'supportRevision', S.UUID, { transaction });
      await query.createTable('InitiativeSupports', {
        suggestionId: {
          type: S.INTEGER, primaryKey: true,
          references: { model: 'Suggestions', key: 'id' }, onDelete: 'CASCADE',
        },
        userId: {
          type: S.INTEGER, primaryKey: true,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
        },
        revision: { type: S.UUID, allowNull: false },
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('InitiativeSupports', ['suggestionId', 'revision'], { transaction });
    });
  },
  async down(query) {
    // PostgreSQL keeps the unused enum label.
    await query.sequelize.transaction(async transaction => {
      await query.bulkUpdate('Suggestions', { type: 'idea' }, { type: 'legislative_initiative' }, { transaction });
      await query.dropTable('InitiativeSupports', { transaction });
      await query.removeColumn('Suggestions', 'supportRevision', { transaction });
      await query.removeColumn('Suggestions', 'legislation', { transaction });
    });
  },
};
