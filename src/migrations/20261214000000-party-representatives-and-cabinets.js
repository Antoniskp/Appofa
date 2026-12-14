'use strict';

module.exports = {
  async up(queryInterface, S) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn('OrganizationMembers', 'partyClaimId', {
        type: S.INTEGER, allowNull: true,
        references: { model: 'OrganizationClaimRequests', key: 'id' }, onDelete: 'SET NULL',
      }, { transaction });
      // Only carry forward independently reviewed claims for the same active membership.
      await queryInterface.sequelize.query(`
        UPDATE "OrganizationMembers" SET "partyClaimId" = (
          SELECT MAX(c.id) FROM "OrganizationClaimRequests" c
          JOIN "Organizations" o ON o.id = c."organizationId"
          WHERE o.type = 'party' AND o."isVerified" = true AND c.status = 'approved'
            AND c."reviewedByUserId" <> c."userId"
            AND c."userId" = "OrganizationMembers"."userId"
            AND c."organizationId" = "OrganizationMembers"."organizationId"
            AND c."reviewedAt" >= "OrganizationMembers"."createdAt"
        ) WHERE status = 'active' AND role IN ('owner', 'admin')
      `, { transaction });
      await queryInterface.createTable('PartyCabinets', {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        organizationId: { type: S.INTEGER, allowNull: false, references: { model: 'Organizations', key: 'id' }, onDelete: 'CASCADE' },
        authorId: { type: S.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL' },
        picks: { type: S.JSON, allowNull: false },
        published: { type: S.BOOLEAN, allowNull: false },
        createdAt: { type: S.DATE, allowNull: false },
      }, { transaction });
      await queryInterface.addIndex('PartyCabinets', ['organizationId', 'published', 'id'], { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('PartyCabinets');
    await queryInterface.removeColumn('OrganizationMembers', 'partyClaimId');
  },
};
