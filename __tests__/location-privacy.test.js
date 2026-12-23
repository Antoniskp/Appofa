const express = require('express');
const request = require('supertest');
const { sequelize, User, Location, LocationLink, Article, Poll, PollOption, PollVote, PollAttachment, Organization, OrganizationMember, UserLocationRole } = require('../src/models');
const { generateToken } = require('../src/services/authService');
const { updateUserProfile } = require('../src/services/userService');
const { getAncestorLocationIds, getDescendantLocationIds } = require('../src/utils/locationUtils');
const { updateLocation } = require('../src/services/locationService');

const app = express();
app.use('/locations', require('../src/routes/locationRoutes'));
app.use('/articles', require('../src/routes/articleRoutes'));
app.use('/polls', require('../src/routes/pollRoutes'));
const get = (path, user) => {
  const req = request(app).get(path);
  return user ? req.set('Authorization', 'Bearer ' + generateToken(user)) : req;
};

let region, town, other, author, member, outsider, draft, story, polls;
beforeAll(async () => {
  await sequelize.sync({ force: true });
  region = await Location.create({ name: 'Region', type: 'prefecture', slug: 'region' });
  town = await Location.create({ name: 'Town', type: 'municipality', slug: 'town', parent_id: region.id });
  other = await Location.create({ name: 'Other', type: 'municipality', slug: 'other' });
  author = await User.create({ username: 'author', profileVisibility: 'hidden' });
  member = await User.create({ username: 'member', homeLocationId: town.id });
  outsider = await User.create({ username: 'outsider' });
  await updateUserProfile(author.id, { homeLocationId: town.id });
  const org = await Organization.create({ name: 'Example', slug: 'example', type: 'organization', createdByUserId: author.id });
  await OrganizationMember.create({ organizationId: org.id, userId: member.id, status: 'active' });
  const article = { authorId: author.id, hideAuthor: true };
  draft = await Article.create({ ...article, title: 'Private draft', status: 'draft' });
  story = await Article.create({ ...article, title: 'Published story', status: 'published' });
  polls = await Poll.bulkCreate([
    { title: 'Public topic', category: 'Υγεία & Wellness', visibility: 'public' },
    { title: 'Login only', visibility: 'private' },
    { title: 'Local topic', visibility: 'locals_only' },
    { title: 'Member topic', visibility: 'private', organizationId: org.id },
  ].map(p => ({ ...p, creatorId: author.id, locationId: town.id, hideCreator: true })));
  await LocationLink.bulkCreate([
    ...[draft, story].map(a => ({ entity_type: 'article', entity_id: a.id, location_id: town.id })),
    ...polls.map(p => ({ entity_type: 'poll', entity_id: p.id, location_id: town.id })),
  ]);
});
afterAll(() => sequelize.close());

test('guest location responses omit draft and restricted records and both sides of hidden home links', async () => {
  const detail = await get('/locations/' + town.id).expect(200);
  expect(detail.body.location).not.toHaveProperty('links');
  expect(detail.body.stats).toMatchObject({ userCount: 1, pollCount: 1, articleCount: 1 });
  const { body } = await get('/locations/' + town.id + '/entities').expect(200);
  expect(body.articles.map(a => a.id)).toEqual([story.id]);
  expect(body.polls.map(p => p.id)).toEqual([polls[0].id]);
  expect(body.articles[0]).not.toHaveProperty('authorId');
  expect(body.polls[0]).not.toHaveProperty('creatorId');
  for (const path of ['user/' + author.id, 'article/' + draft.id, 'poll/' + polls[3].id]) {
    for (const viewer of [null, outsider]) {
      const response = await get('/locations/' + path + '/locations', viewer).expect(200);
      expect(response.body.locations).toEqual([]);
    }
  }
  expect((await get('/locations/user/' + author.id + '/locations', author)).body.locations).toHaveLength(1);
});

test('local and organization checks agree across lists and detail pages', async () => {
  for (const [viewer, count] of [[outsider, 2], [member, 4]]) {
    const { body } = await get('/locations/' + town.id + '/entities', viewer).expect(200);
    expect(body.polls).toHaveLength(count);
    const listed = await get('/polls?locationId=' + town.id, viewer).expect(200);
    expect(listed.body.data).toHaveLength(count);
    for (const p of listed.body.data) expect(p).not.toHaveProperty('creatorId');
  }
  const owner = await get('/locations/' + town.id + '/entities', author).expect(200);
  expect(owner.body.articles).toHaveLength(2);
  expect(owner.body.articles[0].authorId).toBe(author.id);
  const guestArticle = await get('/articles/' + story.id).expect(200);
  expect(guestArticle.body.data.article).not.toHaveProperty('authorId');
  const guestPoll = await get('/polls/' + polls[0].id).expect(200);
  expect(guestPoll.body.data).not.toHaveProperty('creatorId');
  const drafts = await get('/articles?status=draft').expect(200);
  expect(drafts.body.data.articles).toEqual([]);
});

test('profile visibility applies to registered and public reverse lookups', async () => {
  await updateUserProfile(member.id, { homeLocationId: town.id, profileVisibility: 'registered' });
  const path = '/locations/user/' + member.id + '/locations';
  expect((await get(path)).body.locations).toEqual([]);
  expect((await get(path, outsider)).body.locations).toHaveLength(1);
  await updateUserProfile(member.id, { profileVisibility: 'public' });
  expect((await get(path)).body.locations).toHaveLength(1);
});

test('failed validation and failed writes both preserve the previous home and link', async () => {
  const where = { entity_type: 'user', entity_id: author.id };
  for (const homeLocationId of [other.id, null]) {
    await expect(updateUserProfile(author.id, { homeLocationId, mobileTel: 'x'.repeat(31) })).rejects.toMatchObject({ status: 400 });
    expect((await LocationLink.findOne({ where })).location_id).toBe(town.id);
  }
  const write = jest.spyOn(User.prototype, 'save').mockRejectedValueOnce(new Error('simulated write failure'));
  try {
    await expect(updateUserProfile(author.id, { homeLocationId: other.id })).rejects.toThrow('simulated write failure');
  } finally { write.mockRestore(); }
  expect((await author.reload()).homeLocationId).toBe(town.id);
  expect((await LocationLink.findOne({ where })).location_id).toBe(town.id);
});

test('rejects invalid moves, permits valid ones and bounds reads of legacy cycles', async () => {
  for (const parent_id of [region.id, town.id]) {
    expect(await updateLocation(region.id, { parent_id }, 'admin')).toMatchObject({ status: 400 });
  }
  const mod = await User.create({ username: 'moderator', role: 'moderator' });
  await UserLocationRole.create({ userId: mod.id, roleKey: 'moderator', locationId: region.id });
  expect(await updateLocation(town.id, { parent_id: other.id }, 'moderator', mod.id)).toMatchObject({ status: 403 });
  expect(await updateLocation(other.id, { parent_id: region.id }, 'admin')).toMatchObject({ success: true });
  await region.update({ parent_id: town.id });
  try {
    expect(await getAncestorLocationIds(town.id, true)).toEqual([town.id, region.id]);
    expect((await getDescendantLocationIds(region.id)).sort()).toEqual([town.id, other.id].sort());
    await get('/locations?includeUserCounts=true').expect(200);
  } finally { await region.update({ parent_id: null }); }
});

test('location polls expose the first photo and aggregate votes without attachment metadata', async () => {
  const pollId = polls[0].id;
  const option = await PollOption.create({ pollId, text: 'Yes' });
  await PollVote.create({ pollId, optionId: option.id, userId: member.id, isAuthenticated: true });
  const photos = await PollAttachment.bulkCreate([0, 2, 1].map(order => ({
    pollId, order, uploadedByUserId: author.id, size: 100, title: 'File', originalName: 'file',
    storageKey: 'private', thumbnailKey: order ? 'thumb' : null, mimeType: order ? 'image/webp' : 'application/pdf',
  })));
  const { body } = await get('/locations/' + town.id + '/entities').expect(200);
  expect(body.polls[0]).toMatchObject({
    totalVotes: 1, category: 'Υγεία & Wellness', bannerImageUrl: '/api/polls/attachments/' + photos[2].id + '/file?thumbnail=true',
  });
  expect(body.polls[0]).not.toHaveProperty('attachments');
});
