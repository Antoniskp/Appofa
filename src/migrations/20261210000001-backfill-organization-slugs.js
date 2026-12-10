'use strict';

const {
  RESERVED_ORGANIZATION_SLUGS,
  organizationSlugBase,
  findAvailableOrganizationSlug,
} = require('../utils/organizationSlug');

const LEGACY_SLUG_INDEX = 'organization_legacy_slug_unique';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn('Organizations', 'legacySlug', {
        type: Sequelize.STRING(255),
        allowNull: true,
      }, { transaction });
      await queryInterface.addIndex('Organizations', ['legacySlug'], {
        name: LEGACY_SLUG_INDEX,
        unique: true,
        transaction,
      });

      const organizations = await queryInterface.sequelize.query(
        'SELECT id, name, slug FROM "Organizations" ORDER BY id',
        { type: Sequelize.QueryTypes.SELECT, transaction }
      );
      // Keep old slugs occupied so each existing link continues to identify its original profile.
      const occupied = new Set(organizations.map(({ slug }) => slug));
      for (const { id, name, slug } of organizations) {
        const reserved = RESERVED_ORGANIZATION_SLUGS.has(slug);
        if (!reserved && !/^organization(?:-\d+)?$/.test(slug)) continue;

        const base = organizationSlugBase(name);
        if (!reserved && (base === 'organization' || base === slug)) continue;

        const newSlug = await findAvailableOrganizationSlug(base, (candidate) => occupied.has(candidate));
        await queryInterface.bulkUpdate('Organizations', { slug: newSlug, legacySlug: slug }, { id }, { transaction });
        occupied.add(newSlug);
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        'UPDATE "Organizations" SET slug = "legacySlug" WHERE "legacySlug" IS NOT NULL',
        { transaction }
      );
      await queryInterface.removeIndex('Organizations', LEGACY_SLUG_INDEX, { transaction });
      await queryInterface.removeColumn('Organizations', 'legacySlug', { transaction });
    });
  },
};
