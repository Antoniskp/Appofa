'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn('EmailLoginCodes', 'deliveredAt', {
        type: Sequelize.DATE,
        allowNull: true,
      }, { transaction });
      await queryInterface.bulkUpdate('EmailLoginCodes', {
        deliveredAt: Sequelize.col('createdAt'),
      }, {}, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('EmailLoginCodes', 'deliveredAt');
  },
};
