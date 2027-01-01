const S = require('sequelize');
const migration = require('../src/migrations/20270101000000-privacy');
const { guestPollKey } = require('../src/utils/guestPollKey');

test('migration preserves counts, removes network metadata and does not invent consent', async () => {
  const db = new S.Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  process.env.GUEST_POLL_SECRET = 'test-secret-only';
  const q = db.getQueryInterface();
  const id = { type: S.INTEGER, primaryKey: true };
  try {
    for (const table of ['Users', 'UserPoliticalAffiliations']) await q.createTable(table, { id });
    await q.createTable('PollVotes', {
      id, pollId: S.INTEGER, ipAddress: S.STRING, userAgent: S.STRING, sessionId: S.STRING,
      isAuthenticated: S.BOOLEAN, voterKey: S.STRING,
    });
    await q.addIndex('PollVotes', ['pollId', 'voterKey'], { unique: true });
    const ipAddress = '192.0.2.10';
    await q.bulkInsert('PollVotes', [1, 2, 3].map(n => ({
      id: n, pollId: 7, ipAddress, userAgent: 'test', isAuthenticated: n === 3, voterKey: n === 3 ? 'original' : null,
    })));
    await migration.up(q, S);
    const rows = await q.select(null, 'PollVotes', { order: [['id', 'ASC']] });
    expect(rows.map(r => r.voterKey)).toEqual([guestPollKey(7, ipAddress), null, 'original']);
    for (const row of rows) expect(row).toMatchObject({ ipAddress: null, userAgent: null, consentVersion: null });
    await migration.down(q);
    expect(await q.describeTable('PollVotes')).not.toHaveProperty('consentVersion');
  } finally {
    await db.close();
  }
});
