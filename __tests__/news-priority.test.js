const { Article, User, sequelize } = require('../src/models');
const { createArticle, getAllArticles, updateArticle } = require('../src/services/articleService');
const { buildHomepagePayload } = require('../src/services/homepageService');

let admin;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  const author = await User.create({ username: 'priority', email: 'priority@example.com', password: 'password123' });
  admin = { id: author.id, role: 'admin' };
});
afterAll(() => sequelize.close());

test('promotions respect visibility, filters, slot limits and pagination, then expire in place', async () => {
  const stories = await Article.bulkCreate(Array.from({ length: 10 }, (_, i) => ({
    authorId: admin.id, type: 'news', category: i === 6 ? 'Κόσμος' : 'Ελλάδα',
    status: i === 9 ? 'draft' : 'published', title: 'Headline ' + i,
    newsApprovedAt: i === 8 ? null : new Date(2026, 0, i + 1),
    newsPriority: i === 0 || i >= 8 ? 'breaking' : i <= 4 ? 'featured' : 'normal',
    prioritySetAt: new Date(2026, 0, i + 1), priorityUntil: new Date(Date.now() + 3600000),
  })));
  async function feed(filters) {
    const result = await getAllArticles({ type: 'news', status: 'published', orderBy: 'newsApprovedAt', limit: 4, ...filters });
    expect(result.success).toBe(true);
    return result.data.articles.map(item => item.title);
  }
  const titles = (...ids) => ids.map(i => stories[i].title);
  expect(await feed()).toEqual(titles(0, 4, 3, 2));
  expect(await feed({ page: 2 })).toEqual(titles(7, 6, 5, 1));
  expect(await feed({ category: 'Κόσμος' })).toEqual(titles(6));
  const { data } = await buildHomepagePayload({ query: {} }, ['latestNews', 'latestGreekNews']);
  expect(data.latestNews[0].newsPlacement).toBe('breaking');
  expect(data.latestGreekNews.map(a => a.title)).toEqual(titles(4, 7, 5));
  expect(data.latestGreekNews[0].newsPlacement).toBe('featured');
  await Article.update({ priorityUntil: new Date(0) }, { where: {} });
  expect(await feed()).toEqual(titles(7, 6, 5, 4));
});

test('publishing can set a featured slot and rejects unauthorized priority', async () => {
  const input = {
    title: 'Featured at publication', content: 'A complete report. '.repeat(15), category: 'Ελλάδα',
    type: 'news', status: 'published', newsApproved: true, newsPriority: 'featured', priorityHours: 24,
  };
  expect((await createArticle(admin.id, 'editor', input)).status).toBe(403);
  const result = await createArticle(admin.id, 'admin', input);
  expect(result.success).toBe(true);
  expect(result.data.article.newsPriority).toBe('featured');
});

test('only reviewers can promote, unrelated edits preserve expiry, unpublishing clears it', async () => {
  const item = await Article.create({ authorId: admin.id, type: 'news', category: 'Ελλάδα',
    title: 'Important news', status: 'published', newsApprovedAt: new Date() });
  const change = { newsPriority: 'breaking', priorityHours: 2 };
  const update = (fields, user = admin) => updateArticle(item.id, user, fields);
  expect((await update(change, { ...admin, role: 'editor' })).status).toBe(403);
  expect((await update({ ...change, priorityHours: 4 })).status).toBe(400);
  expect((await update(change)).success).toBe(true);
  await item.reload();
  expect(item.priorityUntil - item.prioritySetAt).toBe(7200000);
  const end = item.priorityUntil;
  await update({ title: 'Updated important news' });
  expect((await item.reload()).priorityUntil).toEqual(end);
  await update({ newsPriority: 'normal' });
  expect((await item.reload()).priorityUntil).toBeNull();
  await update(change);
  await update({ status: 'draft' });
  expect((await item.reload()).newsPriority).toBe('normal');
  expect((await update(change)).status).toBe(400);
});
