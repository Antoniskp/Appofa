'use strict';

module.exports = {
  async up(query, S) {
    await query.sequelize.transaction(async transaction => {
      await query.createTable('MunicipalProjects', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        locationId: { type: S.INTEGER, allowNull: false, references: { model: 'Locations', key: 'id' }, onDelete: 'CASCADE' },
        isPublished: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
        revision: { type: S.INTEGER, allowNull: false, defaultValue: 1 },
        current: { type: S.JSON, allowNull: false },
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('MunicipalProjects', ['locationId', 'isPublished'], { transaction });
      await query.createTable('ProjectUpdates', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        projectId: { type: S.INTEGER, allowNull: false, references: { model: 'MunicipalProjects', key: 'id' }, onDelete: 'CASCADE' },
        authorId: { type: S.INTEGER, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
        revision: { type: S.INTEGER, allowNull: false },
        snapshot: { type: S.JSON, allowNull: false },
        createdAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('ProjectUpdates', ['projectId', 'revision'], { unique: true, transaction });
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.dropTable('ProjectUpdates', { transaction });
      await query.dropTable('MunicipalProjects', { transaction });
    });
  },
};
