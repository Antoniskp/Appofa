const S = require('sequelize');
const { sequelize, LinkReview } = require('../src/models');
const { hasExternalLink } = require('../src/services/linkReview');
const migration = require('../src/migrations/20261226000000-link-reviews');

afterAll(() => sequelize.close());

test.each([
  ['https://appofasi.gr/suggestions/2', false],
  ['Read www.appofasi.gr/polls', false],
  ['See https://appofasi.gr.evil.example', true],
  ['[news](https://appofasi.gr@other.example)', true],
  ['Visit //example.org', true],
  ['EXAMPLE.ORG/path', true],
  ['https://appofasi.gr/ and https://other.example', true],
  ['A plain text suggestion', false],
])('recognizes external links in %s', (value, expected) => {
  expect(hasExternalLink(value)).toBe(expected);
});

test('migration supports submissions and removes them when an author is deleted', async () => {
  const query = sequelize.getQueryInterface();
  await query.createTable('Users', { id: { type: S.INTEGER, primaryKey: true } });
  await query.bulkInsert('Users', [{ id: 1 }]);
  await migration.up(query, S);
  await LinkReview.create({ authorId: 1, submission: { kind: 'suggestion' } });
  expect(await LinkReview.count({ where: { approved: false } })).toBe(1);
  await query.bulkDelete('Users', { id: 1 });
  expect(await LinkReview.count()).toBe(0);
  await migration.down(query);
  expect(await query.showAllTables()).not.toContain('LinkReviews');
});
