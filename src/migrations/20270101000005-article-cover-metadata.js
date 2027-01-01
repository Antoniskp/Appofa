module.exports = {
  async up(query, S) {
    await query.addColumn('Articles', 'coverMetadata', { type: S.JSON, allowNull: true });
  },
  async down(query) {
    await query.removeColumn('Articles', 'coverMetadata');
  },
};
