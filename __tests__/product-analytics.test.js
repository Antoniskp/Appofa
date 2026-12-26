const { buildProductMetrics, browserKeyFor } = require('../src/services/productAnalytics');
const { classifyTraffic, discoverSuspectNetworks } = require('../src/services/geoTrafficClassification');

const now = Date.parse('2026-12-26T12:00:00Z');
const at = (date, time = '10:00:00') => date + 'T' + time + 'Z';
const visit = (browserKey, date, userId = null, time) => ({ browserKey, userId, createdAt: at(date, time) });
const user = (id, createdAt) => ({ id, createdAt });
const vote = (userId, firstVoteAt, lastVoteAt = firstVoteAt) => ({ userId, firstVoteAt, lastVoteAt });

describe('consented product metrics', () => {
  test('counts only mature UTC-day cohorts, deduplicates funnel conversions, and excludes owner browser history', () => {
    const data = buildProductMetrics({
      now, period: '7d', hideUserId: 99, registeredAccounts: 3,
      visits: [
        visit('a', '2026-11-20'),
        visit('a', '2026-11-21', 1), visit('a', '2026-11-27', 1), visit('a', '2026-12-20', 1),
        visit('b', '2026-11-21'), visit('b', '2026-11-22', 2),
        visit('c', '2026-12-20'), visit('c', '2026-12-20', null, '10:10:00'), visit('c', '2026-12-20', null, '10:41:00'),
        visit('d', '2026-12-25'), visit('d', '2026-12-26'),
        visit('e', '2026-11-20', null, '11:00:00'), visit('e', '2026-11-21', 1, '12:00:00'),
        visit('f', '2026-11-23'), visit('f', '2026-11-24', 3), visit('f', '2026-11-25', 4),
        visit('owner-browser', '2026-11-20'), visit('owner-browser', '2026-12-20', 99),
      ],
      users: [user(1, at('2026-11-20', '14:00:00')), user(2, at('2026-10-01')), user(3, at('2026-11-24')), user(4, at('2026-11-25'))],
      votes: [
        vote(1, at('2026-11-22'), at('2026-12-21')),
        vote(2, at('2026-12-23')),
        vote(99, at('2026-12-23')),
      ],
    });
    expect(data.browsers).toMatchObject({ active: 3, firstObserved: 2, returning: 1, sessions: 5, records: 6 });
    expect(data.accounts.active).toBe(1);
    expect(data.browserRetention).toEqual([
      { days: 1, eligible: 5, returned: 4, rate: 80 },
      { days: 7, eligible: 4, returned: 1, rate: 25 },
      { days: 30, eligible: 4, returned: 1, rate: 25 },
    ]);
    expect(data.funnel).toMatchObject({ eligibleBrowsers: 4, ambiguousBrowsers: 1, registered: 1, firstVoters: 1 });
    expect(data.participation).toEqual({ registeredAccounts: 3, firstTimeVoters: 1, returningVoters: 1 });
    // Report contains aggregates, never browser IDs or account IDs.
    expect(JSON.stringify(data)).not.toContain('owner-browser');
  });

  test('does not invent rates or an old-data baseline from absent optional history', () => {
    const data = buildProductMetrics({ visits: [], users: [], votes: [], now });
    expect(data.coverage).toEqual({ firstObservedAt: null, measuredPageEvents: 0 });
    expect(data.browserRetention.every(row => row.eligible === 0 && row.rate === null)).toBe(true);
    expect(data.funnel.eligibleBrowsers).toBe(0);
  });

  test('random visitor token is validated and hashed rather than stored raw', () => {
    const token = '918dda42-70c5-43dc-855d-e972682ea7a3';
    expect(browserKeyFor(token)).toHaveLength(64);
    expect(browserKeyFor(token)).toBe(browserKeyFor(token.toUpperCase()));
    expect(browserKeyFor(token)).not.toBe(token);
    expect(browserKeyFor('222.141.5.73')).toBeNull();
    expect(browserKeyFor(browserKeyFor(token))).toBeNull();
  });
});

describe('automation reporting signals', () => {
  test('marks documented anonymous subnet but never an entire country or authenticated visitor', () => {
    expect(classifyTraffic({ ipAddress: '222.141.5.73', userAgent: 'Mozilla/5.0' }).trafficType).toBe('suspected');
    expect(classifyTraffic({ ipAddress: '222.141.6.73', userAgent: 'Mozilla/5.0' }).trafficType).toBe('human');
    expect(classifyTraffic({ ipAddress: '222.141.5.73', userAgent: 'Mozilla/5.0', userId: 12 }).trafficType).toBe('human');
    expect(classifyTraffic({ ipAddress: '222.141.5.73', userAgent: 'Googlebot' }).trafficType).toBe('crawler');
  });

  test('finds similar patterns across many addresses without equating a few shared routes with a bot', () => {
    const paths = ['/articles', '/login', '/polls', '/suggestions', '/videos/new'];
    const rows = Array.from({ length: 12 }, (_, i) =>
      paths.map(path => ({ ipAddress: '203.0.113.' + (i + 1), path, userAgent: 'Mozilla/5.0' }))).flat();
    expect(discoverSuspectNetworks(rows).has('203.0.113.0/24')).toBe(true);
    expect(discoverSuspectNetworks(rows.slice(0, 20)).has('203.0.113.0/24')).toBe(false);
    expect(classifyTraffic(rows[0], discoverSuspectNetworks(rows)).trafficType).toBe('suspected');
  });
});

test('product analytics migration adds and reverses the dedicated table in an isolated database', async () => {
  const { Sequelize, DataTypes } = require('sequelize');
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const migration = require('../src/migrations/20261226162520-product-analytics');
  const query = db.getQueryInterface();
  try {
    await query.createTable('Users', { id: { type: DataTypes.INTEGER, primaryKey: true } });
    await migration.up(query, Sequelize);
    const table = await query.describeTable('ProductVisits');
    expect(Object.keys(table).sort()).toEqual(['browserKey', 'createdAt', 'id', 'userId']);
    const indexes = await query.showIndex('ProductVisits');
    expect(indexes.map(i => i.name)).toEqual(expect.arrayContaining([
      'product_visits_created_at', 'product_visits_browser_time', 'product_visits_user_time',
    ]));
    await migration.down(query, Sequelize);
    expect(await query.showAllTables()).not.toContain('ProductVisits');
    expect(await query.showAllTables()).toContain('Users');
  } finally { await db.close(); }
});
