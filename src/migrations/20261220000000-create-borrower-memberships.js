module.exports = {
  async up(query, T) {
    await query.createTable('BorrowerMemberships', {
      userId: { type: T.INTEGER, primaryKey: true, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
      servicer: { type: T.STRING(32), primaryKey: true, allowNull: false },
      priority: T.STRING(32),
      band: T.INTEGER,
    });
  },
  async down(query) {
    await query.dropTable('BorrowerMemberships');
  },
};
