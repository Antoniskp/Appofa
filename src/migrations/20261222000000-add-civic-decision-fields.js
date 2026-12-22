'use strict';

const table = 'CivicQuestions';
const fields = Sequelize => ({
  decisionStatus: Sequelize.STRING(32),
  decisionDate: Sequelize.DATEONLY,
  decisionSummary: Sequelize.STRING(400),
  officialVotes: Sequelize.JSON,
});

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable(table);
    for (const [name, type] of Object.entries(fields(Sequelize))) {
      if (!columns[name]) await queryInterface.addColumn(table, name, { type, allowNull: true });
    }
  },
  async down(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable(table);
    for (const name of Object.keys(fields(Sequelize))) {
      if (columns[name]) await queryInterface.removeColumn(table, name);
    }
  },
};
