const { Sequelize, DataTypes: S } = require('sequelize');
const migration = require('../src/migrations/20261222000001-party-ballots');

test('migration enforces one current ballot per party and constituency and rolls back', async () => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const qi = db.getQueryInterface();
  try {
    for (const table of ['Organizations', 'Users', 'Locations']) {
      await qi.createTable(table, { id: { type: S.INTEGER, primaryKey: true } });
      await qi.bulkInsert(table, [{ id: 1 }]);
    }
    await migration.up(qi, Sequelize);
    const ballot = { organizationId: 1, districtId: 1, version: 1, createdAt: new Date(), updatedAt: new Date() };
    await qi.bulkInsert('PartyBallots', [ballot]);
    await expect(qi.bulkInsert('PartyBallots', [ballot])).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
    await migration.down(qi);
    expect(await qi.showAllTables()).not.toContain('PartyBallots');
  } finally {
    await db.close();
  }
});
