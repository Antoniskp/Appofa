const express = require('express');
const request = require('supertest');
const { Article, User, sequelize } = require('../src/models');
const { createArticle, updateArticle } = require('../src/services/articleService');
const { syncTags } = require('../src/utils/tagUtils');

const app = express();
app.use('/api/tags', require('../src/routes/tagRoutes'));
app.use('/api/articles', require('../src/routes/articleRoutes'));

beforeAll(async () => {
  await sequelize.sync({ force: true });
});

afterAll(() => sequelize.close());

test('news tag suggestions and search respect public feed visibility', async () => {
  const author = await User.create({ username: 'news-editor', email: 'news-editor@example.com', password: 'password123' });
  const newsApprovedAt = new Date();
  const articleDefaults = { authorId: author.id, type: 'news', status: 'published', category: 'Κόσμος' };
  const [visible, unapproved, draft, analysis] = await Article.bulkCreate([
    { title: 'Published news', newsApprovedAt },
    { title: 'Unapproved news', category: 'Ελλάδα' },
    { title: 'Draft news', category: 'Ελλάδα', status: 'draft', newsApprovedAt },
    { title: 'Published analysis', type: 'analysis' },
  ].map((article) => ({ ...articleDefaults, ...article })));
  const newsTag = 'δημόσια υγεία';
  await syncTags('article', visible.id, [newsTag]);
  await syncTags('article', unapproved.id, [newsTag, 'unapproved']);
  await syncTags('article', draft.id, [newsTag, 'draft']);
  await syncTags('article', analysis.id, ['analysis']);
  await syncTags('poll', visible.id, ['poll']);

  const suggestions = await request(app).get('/api/tags/suggestions').query({ articleType: 'news' }).expect(200);
  expect(suggestions.body.tags).toEqual([{ name: newsTag, slug: 'δημόσια-υγεία', count: 1 }]);

  const feed = await request(app).get('/api/articles').query({ type: 'news', status: 'published', tag: newsTag }).expect(200);
  expect(feed.body.data.articles.map((article) => article.id)).toEqual([visible.id]);

  const categories = await request(app).get('/api/articles/category-counts').query({ type: 'news', status: 'published' }).expect(200);
  expect(categories.body.data.counts).toEqual({ Κόσμος: 1 });

  const allArticles = await request(app).get('/api/tags/suggestions').query({ entityType: 'article' }).expect(200);
  expect(allArticles.body.tags.map(({ name, count }) => [name, count])).toEqual([
    [newsTag, 3], ['analysis', 1], ['draft', 1], ['unapproved', 1],
  ]);

  const textMatch = await Article.create({ ...articleDefaults, title: `Reporting on ${newsTag}`, newsApprovedAt });
  const searchNews = async (search, filters = {}) => {
    const result = await request(app).get('/api/articles')
      .query({ type: 'news', status: 'published', search, ...filters }).expect(200);
    return result.body.data.articles.map(article => article.id);
  };
  expect(new Set(await searchNews(newsTag))).toEqual(new Set([visible.id, textMatch.id]));
  expect(await searchNews('#ΔΗΜΌΣΙΑ')).toEqual([visible.id]);
  expect(await searchNews('#missing')).toEqual([]);
  expect(await searchNews('#δημόσια', { category: 'Ελλάδα' })).toEqual([]);
});

test('category feeds return the saved scene-photo setting and default older stories to unmarked', async () => {
  const author = await User.create({ username: 'scene-editor', email: 'scene-editor@example.com', password: 'password123', role: 'admin' });
  const article = {
    type: 'news', category: 'Ελλάδα', status: 'published', newsApproved: true,
    content: 'Reporting from the scene. ![Scene](/uploads/scene.webp)',
  };
  const marked = await createArticle(author.id, author.role, { ...article, title: 'Reporting with photos', hasScenePhotos: true });
  const unmarked = await createArticle(author.id, author.role, { ...article, title: 'Reporting without marked photos' });
  expect(marked.success && unmarked.success).toBe(true);

  const id = marked.data.article.id;
  await updateArticle(id, author, { summary: 'Updated reporting from the scene' });
  const feed = await request(app).get('/api/articles').query({ type: 'news', status: 'published', category: 'Ελλάδα' }).expect(200);
  expect(feed.body.data.articles).toHaveLength(2);
  expect(feed.body.data.articles).toEqual(expect.arrayContaining([
    expect.objectContaining({ id, hasScenePhotos: true }),
    expect.objectContaining({ id: unmarked.data.article.id, hasScenePhotos: false }),
  ]));

  const invalid = await updateArticle(id, author, { hasScenePhotos: 'true' });
  expect(invalid.status).toBe(400);
  const cleared = await updateArticle(id, author, { hasScenePhotos: false });
  expect(cleared.data.article.hasScenePhotos).toBe(false);
});
