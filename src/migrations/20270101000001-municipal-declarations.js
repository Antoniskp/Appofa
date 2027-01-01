const table = 'MunicipalDeclarations';

module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.createTable(table, {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        userId: { type: S.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
        locationId: { type: S.INTEGER, allowNull: false, references: { model: 'Locations', key: 'id' }, onDelete: 'RESTRICT' },
        kind: { type: S.STRING(12), allowNull: false },
        slot: S.STRING(12),
        status: { type: S.STRING(16), allowNull: false },
        declaredAt: { type: S.DATE, allowNull: false },
        requestedAt: S.DATE,
        reviewedAt: S.DATE,
        reviewerId: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
        method: S.STRING(32),
        revokedAt: S.DATE,
        revokedBy: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
        archivedAt: S.DATE,
      }, { transaction });
      await query.addIndex(table, ['userId', 'kind', 'slot'], { unique: true, transaction });
      await query.addIndex(table, ['status', 'locationId'], { transaction });
    });
  },
  async down(query) {
    await query.dropTable(table);
  },
};
