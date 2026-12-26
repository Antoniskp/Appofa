module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.createTable('LinkReviews', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        authorId: {
          type: S.INTEGER, allowNull: false,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
        },
        approved: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
        submission: S.JSON,
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('LinkReviews', ['authorId', 'approved'], { transaction });
    });
  },
  async down(query) {
    await query.dropTable('LinkReviews');
  },
};
