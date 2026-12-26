'use strict';

module.exports = {
  async up(query, Sequelize) {
    await query.sequelize.transaction(async (transaction) => {
      await query.addColumn('IpAccessRules', 'expiresAt', { type: Sequelize.DATE, allowNull: true }, { transaction });
      await query.addColumn('IpAccessRules', 'rateLimitPerMinute', { type: Sequelize.INTEGER, allowNull: true }, { transaction });
    });
  },

  async down(query) {
    await query.sequelize.transaction(async (transaction) => {
      // Remove only the new feature's rules. Otherwise a throttle could become
      // an indefinite hard block on a rollback to the old schema.
      await query.bulkDelete('IpAccessRules', {
        [require('sequelize').Op.or]: [
          { expiresAt: { [require('sequelize').Op.ne]: null } },
          { rateLimitPerMinute: { [require('sequelize').Op.ne]: null } },
        ],
      }, { transaction });
      await query.removeColumn('IpAccessRules', 'rateLimitPerMinute', { transaction });
      await query.removeColumn('IpAccessRules', 'expiresAt', { transaction });
    });
  },
};
