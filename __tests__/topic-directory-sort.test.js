const express = require('express');
const request = require('supertest');
const { sequelize, Tag, TaggableItem, Topic, TopicFollow, User } = require('../src/models');
const topicRoutes = require('../src/routes/topicRoutes');

const app = express();
app.use('/api/topics', topicRoutes);

async function getTopics(query) {
  const { body } = await request(app).get('/api/topics').query(query).expect(200);
  return body.topics.map((topic) => topic.slug);
}

beforeAll(async () => {
  await sequelize.sync();
  const [railTag, roadTag, featuredTag] = await Tag.bulkCreate([
    { name: 'rail articles' }, { name: 'road articles' }, { name: 'featured topic' },
  ]);
  const [featured, rail] = await Topic.bulkCreate([
    { name: 'Featured topic', slug: 'featured-topic', tagId: featuredTag.id, isFeatured: true },
    { name: 'Rail discussion', slug: 'rail-discussion' },
  ]);
  const users = await User.bulkCreate([
    { username: 'topic-reader-1', email: 'topic-reader-1@example.test', password: 'TopicTest123!' },
    { username: 'topic-reader-2', email: 'topic-reader-2@example.test', password: 'TopicTest123!' },
  ]);
  await TopicFollow.bulkCreate([
    { topicId: featured.id, userId: users[0].id },
    { topicId: featured.id, userId: users[1].id },
    { topicId: rail.id, userId: users[0].id },
  ]);
  await TaggableItem.bulkCreate([
    { tagId: railTag.id, entityType: 'article', entityId: 1 },
    { tagId: railTag.id, entityType: 'article', entityId: 2 },
    { tagId: roadTag.id, entityType: 'article', entityId: 3 },
    { tagId: featuredTag.id, entityType: 'poll', entityId: 1 },
    { tagId: featuredTag.id, entityType: 'poll', entityId: 2 },
    { tagId: featuredTag.id, entityType: 'poll', entityId: 3 },
  ]);
});

afterAll(() => sequelize.close());

test('ranks curated and tag-only topics by article count before applying the limit', async () => {
  await expect(getTopics({ sort: 'articles', limit: 2 })).resolves.toEqual(['rail-articles', 'road-articles']);
});

test('ranks by followers and uses article counts for topics with equal followers', async () => {
  await expect(getTopics({ sort: 'followers' })).resolves.toEqual([
    'featured-topic', 'rail-discussion', 'rail-articles', 'road-articles',
  ]);
});

test('searches before taking the top results in the selected order', async () => {
  await expect(getTopics({ sort: 'followers', q: ' RAIL ', limit: 1 })).resolves.toEqual(['rail-discussion']);
  await expect(getTopics({ sort: 'articles', q: 'rail', limit: 1 })).resolves.toEqual(['rail-articles']);
});

test('keeps the existing order when callers omit the sort', async () => {
  await expect(getTopics({ limit: 1 })).resolves.toEqual(['featured-topic']);
});
