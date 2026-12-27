const request = require('supertest');
const express = require('express');
const { sequelize, User, Location, Suggestion, SuggestionVote, Solution, Poll, PollOption, PollVote, LocationLink, Tag, TaggableItem, Article } = require('../src/models');
const articleService = require('../src/services/articleService');
const homepageRoutes = require('../src/routes/homepageRoutes');
const { buildHomepagePayload } = require('../src/services/homepageService');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-homepage-payload';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/homepage', homepageRoutes);

describe('Homepage Payload API', () => {
  beforeAll(async () => {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });
  });

  it('returns the three latest approved headlines from each news category', async () => {
    const author = await User.create({ username: 'news-author', email: 'news@example.test', password: 'password123' });
    try {
      await Article.bulkCreate([
        ...['Ελλάδα', 'Κόσμος'].flatMap(category => [1, 2, 3, 4].map(day => ({ category, day }))),
        { category: 'Τεχνολογία', day: 5 },
        { category: 'Ελλάδα', day: 6, status: 'draft' },
        { category: 'Κόσμος', day: 7, unapproved: true },
      ].map(({ category, day, status, unapproved }) => ({
        title: `${category} news ${day}`,
        type: 'news',
        category,
        status: status || 'published',
        authorId: author.id,
        newsApprovedAt: unapproved ? null : new Date(Date.UTC(2026, 10, day)),
      })));
      const res = await request(app).get('/api/homepage?sections=latestGreekNews,latestWorldNews');
      expect(res.body.errors).toEqual({});
      expect(res.body.data.latestGreekNews.map(article => article.title)).toEqual(['Ελλάδα news 4', 'Ελλάδα news 3', 'Ελλάδα news 2']);
      expect(res.body.data.latestWorldNews.map(article => article.title)).toEqual(['Κόσμος news 4', 'Κόσμος news 3', 'Κόσμος news 2']);
    } finally {
      await Article.destroy({ where: { authorId: author.id } });
      await author.destroy();
    }
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('returns a consolidated public homepage payload', async () => {
    const res = await request(app).get('/api/homepage');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      latestArticles: [],
      latestNews: [],
      videos: [],
      polls: [],
      suggestions: [],
      prefectures: [],
      tags: {
        article: [],
        suggestion: [],
        poll: [],
      },
      homepageSettings: {
        manifestSection: { enabled: true, audience: 'all' },
        featuredPoll: { enabled: false, audience: 'all', pollId: null },
      },
      featuredPoll: null,
      manifestData: [],
    });
  });

  it('ranks three locations by distinct open public topics', async () => {
    const author = await User.create({ username: 'places', email: 'places@example.test', password: 'password123' });
    const places = await Location.bulkCreate(['Greece', 'Ithaca', 'Rhodes', 'Other'].map(name => ({
      name, slug: name.toLowerCase(), type: name === 'Greece' ? 'country' : 'municipality',
    })));
    const [a, b, c, d] = places.map(place => place.id);
    try {
      const poll = await Poll.create({ title: 'Town poll', creatorId: author.id, locationId: b });
      await LocationLink.create({ entity_type: 'poll', entity_id: poll.id, location_id: b });
      await Poll.create({ title: 'Expired poll', creatorId: author.id, locationId: d, deadline: new Date(0) });
      await Suggestion.bulkCreate([a, a, a, b, c, d, d].map(locationId => ({
        locationId, title: 'Proposal', body: 'Local issue', authorId: author.id,
        visibility: locationId === d ? 'locals_only' : 'public',
      })));
      const res = await request(app).get('/api/homepage?sections=activeLocations');
      expect(res.body.data.activeLocations).toMatchObject([
        { slug: 'greece', topicCount: 3 }, { slug: 'ithaca', topicCount: 2 }, { slug: 'rhodes', topicCount: 1 },
      ]);
    } finally {
      await Suggestion.destroy({ where: { authorId: author.id } });
      await Poll.destroy({ where: { creatorId: author.id } });
      await Location.destroy({ where: { id: [a, b, c, d] } });
      await author.destroy();
    }
  });

  it('selects distinct popular questions plus one recent poll and skips ended polls', async () => {
    const author = await User.create({ username: 'popular-author', email: 'popular@example.test', password: 'password123' });
    const popular = await Poll.create({ title: 'Θέλετε να απαγορεύεται η βιντεοσκόπηση στις αίθουσες των δικαστηρίων;', category: 'Πολιτική & Κοινωνία', creatorId: author.id, createdAt: new Date('2025-01-03') });
    const duplicate = await Poll.create({ title: 'Θέλετε να επιτρέπεται η βιντεοσκόπηση στις αίθουσες των δικαστηρίων;', category: popular.category, creatorId: author.id, createdAt: new Date('2025-01-02') });
    const distinct = await Poll.create({ title: 'Πού χρειάζονται νέες διαβάσεις πεζών;', category: popular.category, creatorId: author.id, createdAt: new Date('2025-01-01') });
    const closed = await Poll.create({ title: 'Popular closed poll', creatorId: author.id, status: 'closed' });
    const expired = await Poll.create({ title: 'Popular expired poll', creatorId: author.id, deadline: new Date(Date.now() - 60000) });
    const newer = await Poll.create({ title: 'Newer quiet poll', creatorId: author.id });
    try {
      for (const poll of [popular, duplicate, distinct, closed, expired]) {
        const option = await PollOption.create({ pollId: poll.id, text: 'Yes', order: 0 });
        await PollVote.create({ pollId: poll.id, optionId: option.id, userId: author.id, isAuthenticated: true });
      }
      const res = await request(app).get('/api/homepage?sections=polls');
      expect(res.body.errors?.polls).toBeUndefined();
      expect(res.body.data.polls.map(poll => poll.id)).toEqual([popular.id, distinct.id, newer.id]);
      expect(res.body.data.polls[2].homepagePlacement).toBe('recent');
    } finally {
      await Poll.destroy({ where: { id: [popular, duplicate, distinct, closed, expired, newer].map(poll => poll.id) } });
      await author.destroy();
    }
  });

  it('balances recent activity, topic variety and local relevance while preserving vote totals', async () => {
    const area = await Location.create({ name: 'Region', slug: 'rank-region', type: 'prefecture' });
    const town = await Location.create({ name: 'Town', slug: 'rank-town', type: 'municipality', parent_id: area.id });
    const user = await User.create({ username: 'ranker', email: 'rank@example.test', password: 'password123', homeLocationId: town.id });
    const daysAgo = days => new Date(Date.now() - days * 86400000);
    const create = (category, days, locationId, visibility = 'public') => Suggestion.create({
      title: 'Town proposal', body: 'Details', authorId: user.id, category, createdAt: daysAgo(days), locationId, visibility,
    });
    const read = async viewer => {
      const { data, errors } = await buildHomepagePayload({ query: {}, user: viewer }, ['suggestions']);
      expect(errors).toEqual({});
      return data.suggestions;
    };
    try {
      const old = await create('Health', 60, town.id);
      const regional = await create('Parks', 12, area.id);
      const local = await create('Transit', 20, town.id, 'locals_only');
      const voted = await create('Housing', 7);
      const answered = await create('Schools', 5);
      await SuggestionVote.bulkCreate([old, voted].map(item => ({
        userId: user.id, targetType: 'suggestion', targetId: item.id, value: 1,
      })));
      await Solution.create({ authorId: user.id, suggestionId: answered.id, body: 'A response' });
      expect((await read()).map(item => item.id)).toEqual([answered.id, voted.id, regional.id]);
      const repeat = await create(' housing ', 1);
      expect((await read()).map(item => item.id)).toEqual([answered.id, voted.id, regional.id]);
      expect((await read(user)).map(item => item.id)).toEqual([local.id, regional.id, answered.id]);
      await Suggestion.destroy({ where: { id: [answered.id, regional.id] } });
      const fallback = await read();
      expect(fallback.map(item => item.id)).toEqual([voted.id, repeat.id, old.id]);
      expect(fallback[2].upvotes).toBe(1);
      const stale = await create('Roads', 50);
      await SuggestionVote.create({
        userId: user.id, targetType: 'suggestion', targetId: stale.id, value: 1,
        createdAt: daysAgo(40), updatedAt: daysAgo(40),
      }, { silent: true });
      await Suggestion.destroy({ where: { id: repeat.id } });
      const older = await read();
      expect(older.map(item => item.id)).toEqual([voted.id, old.id, stale.id]);
      expect(older[2].upvotes).toBe(1);
    } finally {
      await SuggestionVote.destroy({ where: { userId: user.id } });
      await Suggestion.destroy({ where: { authorId: user.id } });
      await user.destroy();
      await town.destroy();
      await area.destroy();
    }
  });

  it('filters an area and its descendants without exposing restricted proposals', async () => {
    const author = await User.create({ username: 'area-author', email: 'area@example.test', password: 'password123' });
    const area = await Location.create({ name: 'Test area', slug: 'test-area', type: 'prefecture' });
    const town = await Location.create({ name: 'Test town', slug: 'test-town', type: 'municipality', parent_id: area.id });
    const other = await Location.create({ name: 'Other town', slug: 'other-town', type: 'municipality' });
    const create = (locationId, visibility) => Suggestion.create({ title: 'Area proposal', body: 'A local issue.', authorId: author.id, locationId, visibility });
    const local = await create(town.id, 'public');
    await create(town.id, 'locals_only');
    await create(town.id, 'private');
    await create(other.id, 'public');
    const [poll, newerPoll, expiredPoll] = await Poll.bulkCreate([
      { title: 'Local consultation', createdAt: new Date('2025-01-01') },
      { title: 'New local consultation', createdAt: new Date('2025-02-01') },
      { title: 'Past local consultation', deadline: new Date('2025-01-02') },
    ].map(entry => ({ ...entry, creatorId: author.id, locationId: town.id })));
    await LocationLink.bulkCreate([poll, newerPoll, expiredPoll].map(entry => ({ location_id: town.id, entity_type: 'poll', entity_id: entry.id })));
    const option = await PollOption.create({ pollId: poll.id, text: 'Yes', order: 0 });
    await PollVote.create({ pollId: poll.id, optionId: option.id, userId: author.id, isAuthenticated: true });
    const result = await request(app).get(`/api/homepage?locationId=${area.id}`);
    expect(result.status).toBe(200);
    expect(result.body.data.suggestions.map(item => item.id)).toEqual([local.id]);
    expect(result.body.data.polls.map(item => item.id)).toEqual([newerPoll.id, poll.id]);
    const elsewhere = await request(app).get(`/api/homepage?locationId=${other.id}`);
    expect(elsewhere.body.data.polls).toEqual([]);
  });

  it.each(['-1', 'abc', '1.5'])('rejects invalid location %s', async locationId => {
    expect((await request(app).get('/api/homepage').query({ locationId })).status).toBe(400);
  });

  it('ranks and limits tags in the database, with deterministic ties and entity isolation', async () => {
    for (const [name, count] of [['alpha', 8], ['beta', 8], ['gamma', 6], ['delta', 5], ['epsilon', 4], ['zeta', 1]]) {
      const tag = await Tag.create({ name });
      await TaggableItem.bulkCreate(Array.from({ length: count }, (_, i) => ({ tagId: tag.id, entityType: 'article', entityId: i + 1 })));
      if (name === 'zeta') await TaggableItem.bulkCreate(Array.from({ length: 10 }, (_, i) => ({ tagId: tag.id, entityType: 'poll', entityId: i + 100 })));
    }
    const result = await request(app).get('/api/homepage?sections=tags');
    expect(result.body.data).toEqual({ tags: { article: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'], poll: ['zeta'], suggestion: [] } });
    expect(result.body.errors).toEqual({});
    expect(result.headers['cache-control']).toBe('private, no-store');
  });

  it('isolates a thrown failure and recovers only the requested section', async () => {
    const spy = jest.spyOn(articleService, 'getAllArticles').mockRejectedValueOnce(new Error('private database details'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await request(app).get('/api/homepage?sections=latestArticles,tags');
      expect(result.status).toBe(200);
      expect(result.body.errors).toEqual({ latestArticles: 'unavailable' });
      expect(result.body.data.tags.article).toHaveLength(5);
      expect(JSON.stringify(result.body)).not.toContain('private database details');
      spy.mockClear();
      const recovered = await request(app).get('/api/homepage?sections=latestArticles');
      expect(recovered.body.errors).toEqual({});
      expect(Object.keys(recovered.body.data)).toEqual(['latestArticles']);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); log.mockRestore(); }
  });

  it('treats a failed service response as unavailable rather than an empty feed', async () => {
    const spy = jest.spyOn(articleService, 'getAllArticles').mockResolvedValueOnce({ success: false });
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await request(app).get('/api/homepage?sections=videos');
      expect(result.body).toEqual({ success: true, data: {}, errors: { videos: 'unavailable' } });
    } finally { spy.mockRestore(); log.mockRestore(); }
  });

  it.each(['unknown', 'polls,unknown', '', 'polls,'])('rejects invalid sections %s', async sections => {
    expect((await request(app).get('/api/homepage').query({ sections })).status).toBe(400);
  });
});
