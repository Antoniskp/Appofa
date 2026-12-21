module.exports = {
  async up(query, T) {
    await query.addColumn('BorrowerMemberships', 'publication', { type: T.JSON, allowNull: true });
  },
  async down(query) {
    // Sequelize's SQLite table rebuild splits the composite primary key into unique columns.
    if (query.sequelize.getDialect() === 'sqlite') {
      await query.sequelize.query('ALTER TABLE "BorrowerMemberships" DROP COLUMN "publication"');
      return;
    }
    await query.removeColumn('BorrowerMemberships', 'publication');
  },
};
