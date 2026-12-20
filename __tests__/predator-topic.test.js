const { sequelize, User, Article, PollOption, TaggableItem } = require('../src/models');
const { getTopicBySlug } = require('../src/services/topicService');
const seed = require('../src/scripts/seed-predator');

beforeAll(() => sequelize.sync());
afterAll(() => sequelize.close());

test('one topic can link different content types with the same ID across repeated imports', async () => {
  const author = await User.create({ username: 'preview-author', role: 'moderator' });
  const existing = await User.create({
    slug: 'nikos-androulakis', firstNameNative: 'Νίκος', lastNameNative: 'Ανδρουλάκης',
    claimStatus: 'claimed', profileVisibility: 'public',
  });
  const ids = await seed(author.id);
  expect(ids.article).toBe(ids.poll);
  expect(ids.article).toBe(ids.suggestion);
  expect(await seed(author.id)).toEqual(ids);
  expect((await getTopicBySlug('predator')).counts).toEqual({ article: 1, poll: 1, suggestion: 1 });
  expect(await PollOption.count({ where: { pollId: ids.poll } })).toBe(5);
  const article = await Article.findByPk(ids.article);
  const people = await article.getLinkedPeople();
  expect(people).toHaveLength(5);
  expect(people.map(person => person.id)).toContain(existing.id);
  const link = await TaggableItem.findOne({ where: { entityType: 'article' } });
  await expect(TaggableItem.create({
    tagId: link.tagId, entityType: 'article', entityId: ids.article,
  })).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
});
