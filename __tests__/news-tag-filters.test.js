const express = require('express');
const request = require('supertest');
const { Article, User, sequelize } = require('../src/models');
const { syncTags } = require('../src/utils/tagUtils');

const app = express();
app.use('/api/tags', require('../src/routes/tagRoutes'));
app.use('/api/articles', require('../src/routes/articleRoutes'));

beforeAll(async () => {
  await sequelize.sync({ force: true });
});

afterAll(() => sequelize.close());

test('news tag suggestions count only articles visible in the public news feed', async () => {
  const author = await User.create({ username: 'news-editor', email: 'news-editor@example.com', password: 'password123' });
  const newsApprovedAt = new Date();
  const articleDefaults = { authorId: author.id, type: 'news', status: 'published' };
  const [visible, unapproved, draft, analysis] = await Article.bulkCreate([
    { title: 'Published news', newsApprovedAt },
    { title: 'Unapproved news' },
    { title: 'Draft news', status: 'draft', newsApprovedAt },
    { title: 'Published analysis', type: 'analysis' },
  ].map((article) => ({ ...articleDefaults, ...article })));
  const newsTag = 'δημόσια υγεία';
  await syncTags('article', visible.id, [newsTag]);
  await syncTags('article', unapproved.id, [newsTag, 'unapproved']);
  await syncTags('article', draft.id, ['draft']);
  await syncTags('article', analysis.id, ['analysis']);
  await syncTags('poll', visible.id, ['poll']);

  const suggestions = await request(app).get('/api/tags/suggestions').query({ articleType: 'news' }).expect(200);
  expect(suggestions.body.tags).toEqual([{ name: newsTag, slug: 'δημόσια-υγεία', count: 1 }]);

  const feed = await request(app).get('/api/articles').query({ type: 'news', status: 'published', tag: newsTag }).expect(200);
  expect(feed.body.data.articles.map((article) => article.id)).toEqual([visible.id]);

  const allArticles = await request(app).get('/api/tags/suggestions').query({ entityType: 'article' }).expect(200);
  expect(allArticles.body.tags.map(({ name, count }) => [name, count])).toEqual([
    [newsTag, 2], ['analysis', 1], ['draft', 1], ['unapproved', 1],
  ]);
});
