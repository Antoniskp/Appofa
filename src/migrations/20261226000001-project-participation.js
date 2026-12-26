'use strict';

module.exports = {
  async up(query, S) {
    if (query.sequelize.getDialect() === 'postgres') {
      await query.sequelize.query(`ALTER TYPE "enum_Comments_entityType" ADD VALUE IF NOT EXISTS 'project'`);
      await query.sequelize.query(`ALTER TYPE "enum_Reports_contentType" ADD VALUE IF NOT EXISTS 'project'`);
    }
    await query.sequelize.transaction(async transaction => {
      await query.addColumn('Comments', 'attachments', { type: S.JSON }, { transaction });
      await query.createTable('CommentFiles', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        commentId: { type: S.INTEGER, allowNull: false, references: { model: 'Comments', key: 'id' }, onDelete: 'CASCADE' },
        slot: { type: S.INTEGER, allowNull: false },
        data: { type: S.BLOB, allowNull: false },
      }, { transaction });
      await query.addIndex('CommentFiles', ['commentId', 'slot'], { unique: true, transaction });
      await query.createTable('ProjectVotes', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        projectId: { type: S.INTEGER, allowNull: false, references: { model: 'MunicipalProjects', key: 'id' }, onDelete: 'CASCADE' },
        userId: { type: S.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE' },
        question: { type: S.STRING(16), allowNull: false },
        answer: { type: S.STRING(12), allowNull: false },
        createdAt: { type: S.DATE, allowNull: false },
        updatedAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await query.addIndex('ProjectVotes', ['projectId', 'userId', 'question'], { unique: true, transaction });
    });
  },
  async down(query) {
    await query.sequelize.transaction(async transaction => {
      await query.dropTable('ProjectVotes', { transaction });
      await query.dropTable('CommentFiles', { transaction });
      await query.removeColumn('Comments', 'attachments', { transaction });
    });
  },
};
