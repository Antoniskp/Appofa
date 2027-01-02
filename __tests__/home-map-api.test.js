const express = require('express');
const request = require('supertest');
const { sequelize, User, Location, LocationSection, Suggestion, Poll, Article, LocationLink, VideoPin, LocationEvent } = require('../src/models');
const app = express();
app.get('/map', require('../src/controllers/homeMapController').list);
let country, region, town, author;
const bounds = { north: 38.1, south: 37.9, west: 23.6, east: 23.9 };
beforeAll(async () => {
  await sequelize.sync({ force: true });
  author = await User.create({ username: 'map-public', email: 'map-public@test.example', password: 'TestPassword123!' });
  country = await Location.create({ name: 'Greece', slug: 'greece', code: 'GR', type: 'country' });
  region = await Location.create({ name: 'Attica', slug: 'map-attica', type: 'prefecture', parent_id: country.id });
  town = await Location.create({ name: 'Athens', name_local: 'Αθήνα', slug: 'map-athens', type: 'municipality', parent_id: region.id, lat: 38, lng: 23.7, bounding_box: bounds });
  await Location.create({ name: 'Outside Greece', slug: 'outside', type: 'country' });
  await Suggestion.bulkCreate([
    { title: 'Public garden proposal', type: 'idea', status: 'open' },
    { title: 'Public open issue', status: 'open' }, { title: 'Private issue', visibility: 'private' },
    { title: 'Locals issue', visibility: 'locals_only' }, { title: 'Resolved issue', status: 'implemented' },
  ].map(item => ({ body: 'A public map issue description.', type: 'problem', mapLat: 38, mapLng: 23.7,
    mapIssueType: 'trash', locationId: town.id, authorId: author.id, ...item })));
  await Poll.bulkCreate([
    { title: 'Active public vote' }, { title: 'Private public vote', visibility: 'private' },
    { title: 'Expired public vote', deadline: new Date('2020-01-01') }, { title: 'Closed public vote', status: 'closed' },
  ].map(item => ({ creatorId: author.id, locationId: town.id, ...item })));
  await LocationSection.bulkCreate([
    { isPublished: true, content: { webcams: [{ label: 'Exact camera', url: 'https://camera.example/live', lat: 38.01, lng: 23.71 },
      { label: 'Source camera', url: 'https://camera.example/source', isWorking: false },
      { label: 'Unsafe camera', url: 'javascript:alert(1)' }] } },
    { isPublished: false, content: { webcams: [{ label: 'Draft camera', url: 'https://camera.example/draft' }] } },
  ].map(item => ({ type: 'webcams', locationId: town.id, ...item })));
});
afterAll(async () => { await sequelize.close(); });

test('national summaries roll up descendants and exclude nonpublic and inactive content', async () => {
  const response = await request(app).get('/map');
  expect(response.status).toBe(200);
  expect(response.body.totals).toEqual({ issues: 1, polls: 1, cameras: 2, news: 0, videos: 0, live: 0, events: 0 });
  expect(response.body.areas[0]).toMatchObject({ id: region.id, lat: 38, lng: 23.7, totals: response.body.totals });
  expect(response.body.location).not.toHaveProperty('boundary_geojson');
  expect(response.body.areas[0]).toHaveProperty('boundary_geojson');
  expect(response.body.items).toEqual([]);
});
test('detail feeds expose only public map fields and apply viewport bounds', async () => {
  const response = await request(app).get('/map').query({ locationId: region.id, detail: true, ...bounds });
  expect(response.body.location).toHaveProperty('boundary_geojson');
  expect(response.body.areas[0]).not.toHaveProperty('boundary_geojson');
  expect(response.body.items).toHaveLength(1);
  expect(response.body.items[0]).toMatchObject({ title: 'Public open issue', kind: 'issues', lat: 38, lng: 23.7 });
  expect(response.body.items[0]).not.toHaveProperty('authorId');
  expect(response.body.items[0]).not.toHaveProperty('body');
  const outside = await request(app).get('/map').query({ detail: true, ...bounds, south: 39, north: 40 });
  expect(outside.body.items).toEqual([]);
  const scoped = await request(app).get('/map').query({ locationId: town.id });
  expect(scoped.body.location.bounding_box).toEqual(bounds);
});
test('votes use approximate area pins and cameras retain exact/source pin accuracy', async () => {
  const votes = await request(app).get('/map').query({ layer: 'polls', detail: true, ...bounds });
  expect(votes.status).toBe(200);
  expect(votes.body.items).toEqual([expect.objectContaining({ title: 'Active public vote', approximate: true, href: expect.stringMatching(/^\/polls\//) })]);
  const cameras = await request(app).get('/map').query({ layer: 'cameras', detail: true, ...bounds });
  expect(cameras.body.items).toEqual([
    expect.objectContaining({ title: 'Exact camera', approximate: false, lat: 38.01, isWorking: true }),
    expect.objectContaining({ title: 'Source camera', approximate: true, isWorking: false }),
  ]);
});
test('search handles Greek accents and stays within Greece', async () => {
  const response = await request(app).get('/map').query({ search: 'αθηνα' });
  expect(response.body.locations.map(item => item.id)).toEqual([town.id]);
  expect((await request(app).get('/map').query({ search: 'Outside' })).body.locations).toEqual([]);
});

test('event summaries and pins include only published, upcoming or ongoing events with exact points', async () => {
  const now = Date.now();
  const [ongoing, upcoming] = await LocationEvent.bulkCreate([
    { title: 'Ongoing event', start: new Date(now - 3600000) },
    { title: 'Upcoming event' },
    { title: 'Pending event', status: 'pending' },
    { title: 'Rejected event', status: 'rejected' },
    { title: 'Cancelled event', status: 'cancelled' },
    { title: 'Ended event', start: new Date(now - 7200000), end: new Date(now - 3600000) },
    { title: 'No pin', mapLat: null, mapLng: null },
    { title: 'Outside view', mapLat: 39 },
  ].map(event => ({ description: 'Public event description.', authorId: author.id, locationId: town.id,
    start: new Date(now + 3600000), end: new Date(now + 7200000), timezone: 'Europe/Athens',
    mapLat: 38, mapLng: 23.7, status: 'published', ...event })));

  const response = await request(app).get('/map').query({ layer: 'events', detail: true, ...bounds });
  expect(response.status).toBe(200);
  expect(response.body.totals.events).toBe(3);
  expect(response.body.areas[0].totals.events).toBe(3);
  expect(response.body.pagination.total).toBe(2);
  expect(response.body.items).toEqual([ongoing, upcoming].map(event => expect.objectContaining({
    id: `event-${event.id}`, title: event.title, kind: 'events', lat: 38, lng: 23.7,
    href: `/events/${event.id}`, start: event.start.toISOString(),
  })));
  expect(response.body.items[0]).not.toHaveProperty('authorId');
  const scoped = await request(app).get('/map').query({ layer: 'events', locationId: town.id, detail: true, ...bounds });
  expect(scoped.body.items).toEqual(response.body.items);
});

test('news pins require published approved stories and deduplicate area totals', async () => {
  const articles = await Article.bulkCreate([
    { title: 'Approved local story', status: 'published', newsApprovedAt: new Date() },
    { title: 'Unapproved local story', status: 'published' },
    { title: 'Draft local story', status: 'draft', newsApprovedAt: new Date() },
  ].map(article => ({ ...article, type: 'news', authorId: author.id })));
  await LocationLink.bulkCreate(articles.map(article => ({ entity_type: 'article', entity_id: article.id, location_id: town.id })));
  await LocationLink.create({ entity_type: 'article', entity_id: articles[0].id, location_id: region.id });
  const response = await request(app).get('/map').query({ layer: 'news', detail: true, ...bounds });
  expect(response.status).toBe(200);
  expect(response.body.totals.news).toBe(1);
  expect(response.body.items).toEqual([expect.objectContaining({ title: 'Approved local story', approximate: true, href: `/news/${articles[0].id}` })]);
});

test('live pins exclude pending and expired streams and support unlinked national pins', async () => {
  await VideoPin.bulkCreate([
    { title: 'Public live stream', status: 'approved' },
    { title: 'Pending live stream', status: 'pending' },
    { title: 'Expired live stream', status: 'approved', expiresAt: new Date('2020-01-01') },
    { title: 'Unlinked live stream', status: 'approved', locationId: null },
  ].map(pin => ({ contentType: 'live', lat: 38, lng: 23.7, locationId: town.id, submittedByUserId: author.id,
    sourceProvider: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=test', ...pin })));
  const response = await request(app).get('/map').query({ layer: 'live', detail: true, ...bounds });
  expect(response.status).toBe(200);
  expect(response.body.totals.live).toBe(2);
  expect(response.body.items.map(item => item.title)).toEqual(expect.arrayContaining(['Public live stream', 'Unlinked live stream']));
  expect(response.body.items).toHaveLength(2);
  expect(response.body.items[0].href).toBe('https://www.youtube.com/watch?v=test');
  const scoped = await request(app).get('/map').query({ layer: 'live', locationId: town.id, detail: true, ...bounds });
  expect(scoped.body.items.map(item => item.title)).toEqual(['Public live stream']);
});
test('combined layers apply filters to visible points and area counts, with public data only', async () => {
  const response = await request(app).get('/map').query({
    detail: true, ...bounds, layer: 'issues,cameras,polls', issueType: 'trash',
    issueStatus: 'implemented', camera: 'working', days: 7, within: 7,
  });
  expect(response.status).toBe(200);
  expect(response.body.items.map(item => item.title)).toEqual(['Resolved issue', 'Exact camera']);
  expect(response.body.pagination.total).toBe(2);
  expect(response.body.areas[0].totals).toMatchObject({ issues: 1, cameras: 1, polls: 0 });
  const result = await request(app).get('/map').query({ municipalities: true });
  expect(result.body.locations).toEqual([expect.objectContaining({ id: town.id, parent: expect.objectContaining({ id: region.id }) })]);
});

test.each([{ layer: 'polls,polls' }, { layer: 'issues,private' }, { days: -1 }, { issueStatus: 'private' }, { camera: 'unknown' }])('rejects invalid filters %j', async query => {
  expect((await request(app).get('/map').query(query)).status).toBe(400);
});

test('paginates visible issues with stable ordering', async () => {
  await Suggestion.bulkCreate(Array.from({ length: 101 }, (_, index) => ({ title: `Public issue ${index}`, body: 'A map issue description.',
    type: 'problem', visibility: 'public', status: 'open', mapLat: 38, mapLng: 23.7, locationId: town.id, authorId: author.id })));
  const first = await request(app).get('/map').query({ detail: true, ...bounds });
  const next = await request(app).get('/map').query({ detail: true, page: 2, ...bounds });
  const mixed = await request(app).get('/map').query({ detail: true, ...bounds, layer: 'issues,cameras' });
  expect(mixed.body.pagination).toMatchObject({ total: 104, totalPages: 3 });
  expect(mixed.body.items.filter(item => item.kind === 'cameras')).toHaveLength(2);
  const last = await request(app).get('/map').query({ detail: true, ...bounds, layer: 'issues,cameras', page: 3 });
  expect(last.body.items.map(item => item.id)).toEqual(next.body.items.map(item => item.id));
  expect(first.body.items).toHaveLength(100);
  expect(next.body.items).toHaveLength(2);
  const marker = next.body.items[1].id;
  const search = await request(app).get('/map').query({ detail: true, ...bounds, search: 'PUBLIC OPEN', days: 365 });
  expect(search.body.items.map(item => item.id)).toEqual([marker]);
  const privateSearch = await request(app).get('/map').query({ detail: true, ...bounds, search: 'Private', layer: 'issues,polls' });
  expect(privateSearch.body.items).toEqual([]);
  const filtered = await request(app).get('/map').query({ detail: true, ...bounds, layer: 'cameras', search: 'αθηνα', camera: 'offline' });
  expect(filtered.body.items.map(item => item.title)).toEqual(['Source camera']);
  const shared = await request(app).get('/map').query({ detail: true, ...bounds, marker });
  expect(shared.body.items[0].id).toBe(marker);
  expect(shared.body.pagination.total).toBe(102);
  const hidden = await Suggestion.findOne({ where: { visibility: 'private' } });
  const denied = await request(app).get('/map').query({ detail: true, ...bounds, marker: 'issue-' + hidden.id });
  expect(denied.body.items).toEqual(first.body.items);
  expect(new Set([...first.body.items, ...next.body.items].map(item => item.id)).size).toBe(102);
});
test.each([{ locationId: 'bad' }, { layer: 'private' }, { detail: 'true' }, { page: '0' }, { north: 0 }, { ...bounds, south: 50 }])('rejects invalid map query %j', async query => {
  expect((await request(app).get('/map').query(query)).status).toBe(400);
});

test('camera search skips electoral districts sharing an island name', async () => {
  await Location.create({ name: 'Corfu', slug: 'corfu', type: 'electoral_district', parent_id: region.id });
  const north = await Location.create({ name: 'North Corfu', slug: 'north-corfu', type: 'municipality', parent_id: region.id });
  const response = await request(app).get('/map').query({ search: 'corfu', layer: 'cameras' });
  expect(response.body.locations.map(place => place.id)).toEqual([north.id]);
});

test('exact editorial pins work without area links and replace approximate pins', async () => {
  const [story, video] = await Article.bulkCreate([
    { title: 'Pinned story', type: 'news', newsApprovedAt: new Date() },
    { title: 'Pinned video', type: 'video' },
    { title: 'Private video', type: 'video', status: 'draft' },
    { title: 'Unapproved story', type: 'news' },
  ].map(item => ({ status: 'published', authorId: author.id, mapLat: 38.02, mapLng: 23.75, ...item })));
  await LocationLink.bulkCreate([town, region].map(area => ({
    entity_type: 'article', entity_id: story.id, location_id: area.id,
  })));
  const query = { layer: 'news,videos', detail: true, ...bounds };
  const { body } = await request(app).get('/map').query(query).expect(200);
  expect(body.totals.videos).toBe(1);
  expect(body.items.filter(item => !item.approximate)).toEqual([
    expect.objectContaining({ id: `news-${story.id}`, lat: 38.02, lng: 23.75 }),
    expect.objectContaining({ kind: 'videos', href: `/videos/${video.id}`, lat: 38.02, lng: 23.75 }),
  ]);
  const scoped = await request(app).get('/map').query({ ...query, locationId: town.id }).expect(200);
  expect(scoped.body.totals.videos).toBe(0);
  expect(scoped.body.items.filter(item => item.href === `/news/${story.id}`)).toHaveLength(1);
});

test.each(['news', 'video'])('%s pins persist through edits and can be cleared', async type => {
  const { createArticle, updateArticle } = require('../src/services/articleService');
  const pin = { mapLat: 38.01, mapLng: 23.72 };
  const result = await createArticle(author.id, author.role, {
    type, title: 'A story on the map', content: 'A longer description', status: 'draft', ...pin,
  });
  expect(result).toMatchObject({ success: true, data: { article: pin } });
  const id = result.data.article.id;
  expect(await updateArticle(id, author, { mapLat: 34 })).toMatchObject({ status: 400 });
  expect(await updateArticle(id, author, { ...pin, mapLng: 181 })).toMatchObject({ status: 400 });
  expect(await updateArticle(id, author, { title: 'Updated story on the map' })).toMatchObject({ success: true });
  expect(await Article.findByPk(id)).toMatchObject(pin);
  const cleared = { mapLat: null, mapLng: null };
  expect(await updateArticle(id, author, cleared)).toMatchObject({ success: true });
  expect(await Article.findByPk(id)).toMatchObject(cleared);
});
