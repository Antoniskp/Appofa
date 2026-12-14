const { Sequelize, DataTypes: S } = require('sequelize');
const migration = require('../src/migrations/20261214000000-party-representatives-and-cabinets');

test('migration preserves active, independently approved representatives and can be rolled back', async () => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const qi = db.getQueryInterface();
  const id = { type: S.INTEGER, primaryKey: true };
  try {
    await qi.createTable('Organizations', { id, type: S.STRING, isVerified: S.BOOLEAN });
    await qi.createTable('Users', { id });
    await qi.createTable('OrganizationMembers', { id, organizationId: S.INTEGER, userId: S.INTEGER, role: S.STRING, status: S.STRING, createdAt: S.DATE });
    await qi.createTable('OrganizationClaimRequests', { id, organizationId: S.INTEGER, userId: S.INTEGER, status: S.STRING, reviewedAt: S.DATE, reviewedByUserId: S.INTEGER });
    await qi.bulkInsert('Organizations', [{ id: 1, type: 'party', isVerified: true }]);
    await qi.bulkInsert('OrganizationMembers', [1, 2, 3, 4].map(userId => ({
      id: userId, organizationId: 1, userId, role: userId === 3 ? 'member' : 'admin', status: 'active', createdAt: new Date(1),
    })));
    await qi.bulkInsert('OrganizationClaimRequests', [1, 2, 3].map(userId => ({
      id: userId, organizationId: 1, userId, reviewedByUserId: 2, reviewedAt: new Date(2), status: 'approved',
    })));
    await migration.up(qi, Sequelize);
    const [rows] = await db.query('SELECT "partyClaimId" FROM "OrganizationMembers" ORDER BY id');
    expect(rows.map(row => row.partyClaimId)).toEqual([1, null, null, null]);
    expect(await qi.showAllTables()).toContain('PartyCabinets');
    await migration.down(qi);
    expect(await qi.showAllTables()).not.toContain('PartyCabinets');
    expect((await qi.describeTable('OrganizationMembers')).partyClaimId).toBeUndefined();
  } finally {
    await db.close();
  }
});
