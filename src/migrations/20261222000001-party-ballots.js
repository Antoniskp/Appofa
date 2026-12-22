'use strict';

module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      const reference = (model, onDelete) => ({
        type: S.INTEGER, references: { model, key: 'id' }, onDelete, allowNull: onDelete === 'SET NULL',
      });
      await query.createTable('PartyBallots', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        organizationId: reference('Organizations', 'CASCADE'),
        districtId: reference('Locations', 'RESTRICT'),
        authorId: reference('Users', 'SET NULL'),
        publishedById: reference('Users', 'SET NULL'),
        version: { type: S.INTEGER, allowNull: false },
        draft: S.JSON,
        published: S.JSON,
        publishedAt: S.DATE,
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('PartyBallots', ['organizationId', 'districtId'], { unique: true, transaction });
    });
  },
  async down(query) {
    await query.dropTable('PartyBallots');
  },
};
