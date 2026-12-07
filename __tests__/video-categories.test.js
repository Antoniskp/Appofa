const { sequelize, Article, Location, LocationLink, Tag, User } = require('../src/models');
const { createArticle, updateArticle, getAllArticles, getCategoryCounts } = require('../src/services/articleService');
const { getTopicBySlug } = require('../src/services/topicService');

describe('Video kind and topic filtering', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    const user = await User.create({ username: 'videoeditor', email: 'video@example.com', password: 'password123', role: 'editor' });
    await Article.bulkCreate([
      { title: 'Economy lesson', category: 'Οικονομία', sourceMeta: { videoKind: 'educational' } },
      { title: 'Health lesson', category: 'Υγεία', sourceMeta: { videoKind: 'educational' } },
      { title: 'Economy news', category: 'Οικονομία', sourceMeta: { videoKind: 'news' } },
      { title: 'Legacy video', category: 'Οικονομία', sourceMeta: null },
    ].map((item) => ({ ...item, content: '', type: 'video', status: 'published', authorId: user.id })));
  });
  afterAll(() => sequelize.close());

  test('filters kind and topic before pagination', async () => {
    const result = await getAllArticles({ type: 'video', videoKind: 'educational', category: 'Οικονομία', limit: 1 }, null);
    expect(result.success).toBe(true);
    expect(result.data.articles.map((item) => item.title)).toEqual(['Economy lesson']);
    expect(result.data.pagination.totalPages).toBe(1);
  });

  test('counts topics within each kind and keeps legacy videos in all', async () => {
    const result = await getCategoryCounts({ type: 'video', videoKind: 'news' });
    expect(result.data.counts).toEqual({ 'Οικονομία': 1 });
    const all = await getAllArticles({ type: 'video' }, null);
    expect(all.data.articles).toHaveLength(4);
  });

  test('rejects invalid kinds', async () => {
    expect((await getAllArticles({ videoKind: 'invalid' }, null)).status).toBe(400);
    expect((await getCategoryCounts({ videoKind: 'invalid' })).status).toBe(400);
  });

  test('publishes an open tag that can be used with a video topic and location filter', async () => {
    const user = await User.findOne({ where: { username: 'videoeditor' } });
    const location = await Location.create({ name: 'Test town', slug: 'test-town', type: 'municipality' });
    const matching = await createArticle(user.id, user.role, {
      title: 'Local employment video', type: 'video', status: 'published', category: 'Οικονομία',
      sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceProvider: 'youtube', tags: ['Local jobs'],
      locationId: location.id,
    });
    expect(matching.success).toBe(true);
    const { article } = matching.data;

    const outsideLocation = await createArticle(user.id, user.role, {
      title: 'Other employment video', type: 'video', status: 'published', category: 'Οικονομία',
      sourceUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', sourceProvider: 'youtube', tags: ['Local jobs'],
    });
    expect(outsideLocation.success).toBe(true);
    expect(await getTopicBySlug('local-jobs')).toMatchObject({ tagName: 'local jobs', count: 2 });

    const result = await getAllArticles({ type: 'video', category: 'Οικονομία', tag: 'local jobs', locationId: location.id }, null);
    expect(result.data.articles.map((item) => item.id)).toEqual([article.id]);
    expect(result.data.articles[0].tags).toEqual(['local jobs']);
  });

  test('rolls back the video and its location link when saving tags fails', async () => {
    const user = await User.findOne({ where: { username: 'videoeditor' } });
    const location = await Location.create({ name: 'Rollback town', slug: 'rollback-town', type: 'municipality' });
    const video = {
      title: 'Video to retry', type: 'video', status: 'published',
      sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sourceProvider: 'youtube',
      tags: ['Rollback tag'], locationId: location.id,
    };
    const failingTag = jest.spyOn(Tag, 'findOrCreate').mockRejectedValueOnce(new Error('Tag save failed'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await createArticle(user.id, user.role, video)).toMatchObject({ success: false, status: 500 });
      expect(failingTag).toHaveBeenCalled();
      expect(await Article.count({ where: { title: video.title } })).toBe(0);
      expect(await LocationLink.count({ where: { location_id: location.id } })).toBe(0);
    } finally {
      failingTag.mockRestore();
      log.mockRestore();
    }

    expect(await createArticle(user.id, user.role, video)).toMatchObject({ success: true });
    expect(await Article.count({ where: { title: video.title } })).toBe(1);
    expect(await LocationLink.count({ where: { location_id: location.id } })).toBe(1);
  });

  test('saves Facebook video posts and rebuilds the player when the video link changes', async () => {
    const user = await User.findOne({ where: { username: 'videoeditor' } });
    const reel = 'https://www.facebook.com/reel/1234567890/';
    const result = await createArticle(user.id, user.role, {
      title: 'Public Facebook Reel', type: 'video', status: 'published',
      sourceUrl: `${reel}?mibextid=share`, sourceProvider: 'facebook',
      embedUrl: 'https://example.com/iframe', embedHtml: '<iframe src="https://example.com/iframe"></iframe>',
    });
    expect(result.success).toBe(true);

    const article = await Article.findByPk(result.data.article.id);
    expect(article).toMatchObject({ sourceUrl: reel, sourceProvider: 'facebook', embedHtml: null });
    expect(new URL(article.embedUrl).searchParams.get('href')).toBe(reel);

    const nextUrl = 'https://www.facebook.com/example/videos/9876543210/';
    const update = await updateArticle(article.id, user, { sourceProvider: 'facebook', sourceUrl: nextUrl });
    expect(update.success).toBe(true);
    await article.reload();
    expect(article.sourceUrl).toBe(nextUrl);
    expect(new URL(article.embedUrl).searchParams.get('href')).toBe(nextUrl);
  });
});
