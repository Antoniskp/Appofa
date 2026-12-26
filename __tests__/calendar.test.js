const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { sequelize, User, Location, UserLocationRole, LocationEvent, Notification, Poll, LocationLink } = require('../src/models');
jest.mock('../src/services/pushService', () => ({ getUnreadCount: jest.fn().mockResolvedValue(1), sendPushToUser: jest.fn().mockResolvedValue({}) }));
const { storeCsrfToken } = require('../src/utils/csrf');
const app = express();
app.use(express.json());
app.use('/api/calendar', require('../src/routes/calendarRoutes'));
let author, moderator, outsider, parent, town, greece;
const payload = { title: 'Community meeting', description: 'Discuss the park.', start: '2026-10-20T18:00:00+03:00', end: '2026-10-20T19:00:00+03:00', timezone: 'Europe/Athens', allDay: false, category: 'meeting' };
const range = 'start=2026-10-01T00:00:00Z&end=2026-11-01T00:00:00Z';
const headers = user => {
  const csrf = `calendar-csrf-${user.id}`;
  storeCsrfToken(csrf, user.id);
  return { Authorization: `Bearer ${jwt.sign({ id: user.id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET)}`, Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
};
const create = (actor = author, values = {}) => request(app).post('/api/calendar/events').set(headers(actor)).send({ ...payload, locationId: town.id, ...values });
const update = (id, actor, body) => request(app).patch(`/api/calendar/events/${id}`).set(headers(actor)).send(body);
beforeAll(async () => {
  await sequelize.sync({ force: true });
  parent = await Location.create({ name: 'Parent', slug: 'calendar-parent', type: 'country' });
  town = await Location.create({ name: 'Town', slug: 'calendar-town', type: 'municipality', parent_id: parent.id });
  greece = await Location.create({ name: 'Greece', slug: 'greece', code: 'GR', type: 'country' });
  author = await User.create({ emailVerified: true, username: 'cal-author', email: 'cal-author@example.test', password: 'Password123!', role: 'viewer', isVerified: true });
  moderator = await User.create({ emailVerified: true, username: 'cal-mod', email: 'cal-mod@example.test', password: 'Password123!', role: 'moderator', isVerified: true });
  outsider = await User.create({ emailVerified: true, username: 'cal-other', email: 'cal-other@example.test', password: 'Password123!', role: 'moderator', isVerified: true, homeLocationId: town.id });
  await UserLocationRole.create({ userId: moderator.id, locationId: parent.id, roleKey: 'moderator' });
  await UserLocationRole.create({ userId: moderator.id, locationId: greece.id, roleKey: 'moderator' });
});
beforeEach(async () => {
  await Notification.destroy({ where: {} });
  await LocationEvent.destroy({ where: {} });
  await Poll.destroy({ where: {} });
  await LocationLink.destroy({ where: { entity_type: 'poll' } });
});
afterAll(() => sequelize.close());

test('borrower calendar includes public events across locations and excludes pending and unrelated events', async () => {
  const topic = { category: 'borrowers' };
  await create(moderator, { ...topic, locationId: greece.id, title: 'National meeting' }).expect(201);
  await create(moderator, { ...topic, locationId: parent.id, title: 'Regional meeting' }).expect(201);
  await create(author, { ...topic, title: 'Awaiting moderation' }).expect(201);
  await create(moderator, { locationId: greece.id }).expect(201);
  const result = await request(app).get('/api/calendar?' + range + '&categories=borrowers').expect(200);
  expect(result.body.data.map(entry => entry.title).sort()).toEqual(['National meeting', 'Regional meeting']);
});

test('borrower dates distinguish hearings from judgments and respect calendar filters', async () => {
  const url = '/api/calendar?start=2026-01-01T00:00:00Z&end=2026-12-01T00:00:00Z&source=borrower-date';
  const result = await request(app).get(url + '&categories=borrowers&period=past').expect(200);
  expect(result.body.data.map(entry => entry.href)).toEqual([
    '/funds#act-2026-11-09', '/funds#briefing-2026-06-18', '/funds#ruling26-2026-06-04',
    '/funds#workshop-2026-03-09', '/funds#ruling26-2026-02-05',
  ]);
  expect((await request(app).get(url + '&category=meeting')).body.data).toEqual([]);
  expect((await request(app).get(url + '&locationId=' + town.id)).body.data).toEqual([]);
  const hearing = await request(app).get('/api/calendar?start=2025-02-01T00:00:00Z&end=2025-03-01T00:00:00Z&categories=borrowers').expect(200);
  expect(hearing.body.data[0]).toMatchObject({
    allDay: true, href: '/funds#ruling26-2025-02-27', end: '2025-02-28T00:00:00.000Z',
  });
});

test('mutations require authentication and CSRF', async () => {
  expect((await request(app).post('/api/calendar/events').send(payload)).status).toBe(401);
  const auth = headers(author); delete auth['x-csrf-token'];
  expect((await request(app).post('/api/calendar/events').set(auth).send(payload)).status).toBe(403);
});

test('calendar subscriptions are account-specific and support idempotent changes', async () => {
  const url = '/api/calendar/subscriptions';
  const subscribe = (target, subscribed = true) => request(app).put(url).set(headers(author)).send({ ...target, subscribed });
  expect((await request(app).get(url)).status).toBe(401);
  expect((await request(app).put(url).set({ Authorization: headers(author).Authorization }).send({ category: 'meeting', subscribed: true })).status).toBe(403);
  expect((await subscribe({ category: 'unknown' })).status).toBe(400);
  expect((await subscribe({ category: 'meeting', locationId: town.id })).status).toBe(400);
  expect((await subscribe({ locationId: 9999 })).status).toBe(404);
  expect((await subscribe({ category: 'meeting' })).status).toBe(200);
  expect((await subscribe({ category: 'meeting' })).status).toBe(200);
  expect((await subscribe({ locationId: town.id })).status).toBe(200);
  expect((await request(app).get(url).set(headers(author))).body.data).toEqual({
    categories: ['meeting'],
    locations: [expect.objectContaining({ id: town.id, name: town.name })],
  });
  expect((await request(app).get(url).set(headers(outsider))).body.data).toEqual({ categories: [], locations: [] });
  expect((await subscribe({ locationId: town.id }, false)).body.data).toEqual({ categories: ['meeting'], locations: [] });
  expect((await subscribe({ category: 'meeting' }, false)).body.data).toEqual({ categories: [], locations: [] });
});

test('calendar selections combine categories and locations before counting and paging', async () => {
  await LocationEvent.bulkCreate([
    ...Array.from({ length: 100 }, (_, i) => ({ title: `Matching meeting ${i}`, category: 'meeting', locationId: parent.id })),
    { title: 'Matches both', category: 'meeting', locationId: town.id },
    { title: 'Location only', category: 'culture', locationId: town.id },
    { title: 'Excluded location', category: 'culture', locationId: parent.id },
    { title: 'Excluded pending event', category: 'meeting', locationId: town.id, status: 'pending' },
  ].map(values => ({ ...payload, authorId: author.id, status: 'published', ...values })));
  const linked = await Poll.create({ creatorId: author.id, title: 'Linked poll', deadline: '2026-10-21T12:30:00Z' });
  await LocationLink.create({ location_id: town.id, entity_type: 'poll', entity_id: linked.id });
  const filters = `categories=meeting&locationIds=${town.id}`;
  const url = `/api/calendar?${range}&${filters}`;
  const first = await request(app).get(url);
  expect(first.body.pagination).toEqual({ page: 1, total: 103, totalPages: 2 });
  const second = await request(app).get(`${url}&page=2`);
  expect(second.body.data.map(entry => entry.title)).toEqual(['Matches both', 'Location only', 'Linked poll']);
  expect((await request(app).get(`/api/calendar/next?from=2026-10-21&${filters}`)).body.day).toBe('2026-10-21');
  expect((await request(app).get(`${url}&category=culture`)).status).toBe(400);
  const scoped = await request(app).get(`/api/calendar?${range}&categories=meeting,culture&locationId=${town.id}`);
  expect(scoped.body.data.map(entry => entry.title)).toEqual(['Matches both', 'Location only']);
  expect(scoped.body.pagination.total).toBe(2);
});
test('shared calendar includes home and followed events while other events stay discoverable by location', async () => {
  const rhodes = await Location.create({ name: 'Rhodes', slug: 'calendar-rhodes', type: 'municipality', parent_id: parent.id });
  await LocationEvent.bulkCreate([
    { title: 'Rhodes meeting', locationId: rhodes.id, start: '2026-10-19T15:00:00Z', end: '2026-10-19T16:00:00Z' },
    { title: 'Home meeting', locationId: town.id },
    { title: 'Regional meeting', locationId: parent.id },
  ].map(event => ({ ...payload, authorId: author.id, status: 'published', ...event })));
  const url = `/api/calendar?${range}&category=meeting`;
  const shared = `${url}&localEvents=account`;
  const next = '/api/calendar/next?from=2026-10-18&localEvents=account&category=meeting';
  const auth = headers(outsider);

  expect((await request(app).get(shared)).body.data).toEqual([]);
  expect((await request(app).get(shared).set(headers(author))).body.data).toEqual([]);
  const home = await request(app).get(shared).set(auth);
  expect(home.status).toBe(200);
  expect(home.body.data.map(entry => entry.title)).toEqual(['Home meeting', 'Regional meeting']);
  expect(home.body.pagination.total).toBe(2);
  expect((await request(app).get(next).set(auth)).body.day).toBe('2026-10-20');
  expect((await request(app).get(`${url}&locationId=${rhodes.id}`)).body.data.map(entry => entry.title)).toEqual(['Rhodes meeting']);

  const follow = subscribed => request(app).put('/api/calendar/subscriptions').set(auth).send({ locationId: rhodes.id, subscribed });
  expect((await follow(true)).status).toBe(200);
  const followed = await request(app).get(`${shared}&complete=true`).set(auth);
  expect(followed.body.data.map(entry => entry.title)).toEqual(['Rhodes meeting', 'Home meeting', 'Regional meeting']);
  expect((await request(app).get(next).set(auth)).body.day).toBe('2026-10-19');
  expect((await follow(false)).status).toBe(200);
  expect((await request(app).get(shared).set(auth)).body.pagination.total).toBe(2);
});

test('pending records are private and cannot forge publishing or ownership', async () => {
  const created = await create(author, { status: 'published', authorId: outsider.id });
  expect(created.status).toBe(201);
  expect(created.body.data).toMatchObject({ status: 'pending', authorId: author.id });
  const id = created.body.data.id;
  expect((await request(app).get(`/api/calendar?${range}&source=location-event`)).body.data).toEqual([]);
  expect((await request(app).get(`/api/calendar/events/${id}`)).status).toBe(404);
  expect((await request(app).get(`/api/calendar/events/${id}`).set(headers(outsider))).status).toBe(404);
  expect((await request(app).get(`/api/calendar?${range}&view=mine`).set(headers(author))).body.data).toHaveLength(1);
  expect((await request(app).get(`/api/calendar?${range}&view=review&locationId=${town.id}`).set(headers(outsider))).status).toBe(403);
  expect((await request(app).get(`/api/calendar?${range}&view=review&locationId=${town.id}`).set(headers(moderator))).body.data).toHaveLength(1);
  expect((await update(id, outsider, { action: 'publish', revision: 0 })).status).toBe(403);
  expect((await update(id, author, { action: 'publish', revision: 0 })).status).toBe(403);
  expect((await update(id, moderator, { action: 'publish', revision: 0 })).status).toBe(200);
  expect((await update(id, moderator, { action: 'reject', revision: 0 })).status).toBe(409);
  const listed = await request(app).get(`/api/calendar?${range}`);
  expect(listed.body.data[0]).toMatchObject({ source: 'location-event', sourceId: id, href: `/events/${id}`, status: 'published' });
  expect(listed.body.data[0].authorId).toBeUndefined();
});
test('location descendants are opt-in; overlapping events are included', async () => {
  await create(moderator, { start: '2026-09-30T12:00:00Z', end: '2026-10-02T12:00:00Z' });
  await create(moderator, { start: '2026-09-30T12:00:00Z', end: '2026-10-01T00:00:00Z' });
  expect((await request(app).get(`/api/calendar?${range}&locationId=${parent.id}`)).body.data).toHaveLength(0);
  const list = await request(app).get(`/api/calendar?${range}&locationId=${parent.id}&descendants=true`);
  expect(list.body.data).toHaveLength(1);
  expect(list.body.data[0].locationId).toBe(town.id);
});
test('author edits return to approval; cancellation remains publicly visible', async () => {
  const { body } = await create();
  const id = body.data.id;
  await update(id, moderator, { action: 'publish', revision: 0 });
  const edited = await update(id, author, { ...payload, title: 'Updated meeting', revision: 1, status: 'published', locationId: parent.id });
  expect(edited.body.data).toMatchObject({ status: 'pending', locationId: town.id, revision: 2 });
  await update(id, moderator, { action: 'publish', revision: 2 });
  expect((await update(id, author, { action: 'cancel', revision: 3 })).body.data.status).toBe('cancelled');
  expect((await request(app).get(`/api/calendar?${range}`)).body.data[0].status).toBe('cancelled');
});
test('invalid dates, zones, links and excessive ranges fail validation', async () => {
  for (const values of [{ end: payload.start }, { start: '2026-10-20T18:00' }, { timezone: 'Nowhere/City' }, { sourceUrl: 'javascript:alert(1)' }, { allDay: true }, { title: ' ' }]) {
    expect((await create(author, values)).status).toBe(400);
  }
  expect((await create(author, { allDay: true, start: '2026-10-20T00:00:00Z', end: '2026-10-21T00:00:00Z' })).status).toBe(201);
  expect((await request(app).get('/api/calendar?start=2020-01-01T00:00:00Z&end=2026-01-01T00:00:00Z')).status).toBe(400);
});

test('venue pins can be placed, moved and removed while older clients preserve saved pins', async () => {
  for (const pin of [{ mapLat: 38 }, { mapLat: null, mapLng: 23 }, { mapLat: '38', mapLng: 23 },
    { mapLat: 91, mapLng: 23 }, { mapLat: 38, mapLng: 181 }]) {
    expect((await create(moderator, pin)).status).toBe(400);
  }
  const created = await create(moderator, { mapLat: 38, mapLng: 23.7 });
  expect(created.status).toBe(201);
  const { id } = created.body.data;
  expect((await request(app).get(`/api/calendar/events/${id}`)).body.data).toMatchObject({ mapLat: 38, mapLng: 23.7 });
  expect((await update(id, moderator, { ...payload, revision: 0 })).body.data).toMatchObject({ mapLat: 38, mapLng: 23.7 });
  expect((await update(id, moderator, { ...payload, revision: 1, mapLat: 0, mapLng: 24 })).body.data).toMatchObject({ mapLat: 0, mapLng: 24 });
  expect((await update(id, moderator, { ...payload, revision: 2, mapLat: null, mapLng: null })).body.data).toMatchObject({ mapLat: null, mapLng: null });
});

test('complete month returns more than 100 events, without exposing pending entries', async () => {
  await LocationEvent.bulkCreate(Array.from({ length: 125 }, (_, i) => ({
    ...payload, locationId: town.id, authorId: author.id, title: `Event ${i}`, status: 'published',
  })));
  await create();
  const page = await request(app).get(`/api/calendar?${range}`);
  expect(page.body.data).toHaveLength(100);
  const month = await request(app).get(`/api/calendar?${range}&complete=true`);
  expect(month.status).toBe(200);
  expect(month.body.data.filter(entry => entry.source === 'location-event')).toHaveLength(125);
  expect(month.body.pagination).toEqual({ page: 1, totalPages: 1, total: month.body.data.length });
  expect((await request(app).get('/api/calendar?start=2026-01-01T00:00:00Z&end=2026-04-01T00:00:00Z&complete=true')).status).toBe(400);
});

test('upcoming includes ongoing events and respects the local end of all-day events', async () => {
  await create(moderator, { title: 'Ended', start: '2026-10-20T00:00:00Z', end: '2026-10-20T01:00:00Z' });
  await create(moderator, { title: 'Ongoing', start: '2026-10-20T00:00:00Z', end: '2026-10-21T04:00:00Z' });
  await create(moderator, { title: 'Still today in LA', allDay: true, timezone: 'America/Los_Angeles', start: '2026-10-20T00:00:00Z', end: '2026-10-21T00:00:00Z' });
  await create(moderator, { title: 'Ended in Athens', allDay: true, timezone: 'Europe/Athens', start: '2026-10-20T00:00:00Z', end: '2026-10-21T00:00:00Z' });
  const upcoming = await request(app).get('/api/calendar?start=2026-10-21T02:00:00Z&end=2026-11-01T00:00:00Z&period=upcoming&source=location-event');
  expect(upcoming.body.data.map(e => e.title).sort()).toEqual(['Ongoing', 'Still today in LA']);
  const past = await request(app).get('/api/calendar?start=2026-10-01T00:00:00Z&end=2026-10-21T02:00:00Z&period=past&source=location-event');
  expect(past.body.data.map(e => e.title).sort()).toEqual(['Ended', 'Ended in Athens']);
});

test('rejection requires private feedback and sends one author notification after successful review', async () => {
  const { body } = await create();
  const id = body.data.id;
  expect((await update(id, moderator, { action: 'reject', revision: 0 })).status).toBe(400);
  expect(await Notification.count()).toBe(0);
  const rejected = await update(id, moderator, { action: 'reject', revision: 0, reviewNote: 'Please confirm the venue.' });
  expect(rejected.body.data.reviewNote).toBe('Please confirm the venue.');
  const notice = await Notification.findOne();
  expect(notice.userId).toBe(author.id);
  expect(notice.actionUrl).toBe(`/events/${id}`);
  expect(notice.metadata).toMatchObject({ kind: 'calendar_review', status: 'rejected' });
  expect((await update(id, moderator, { action: 'reject', revision: 0, reviewNote: 'Duplicate' })).status).toBe(409);
  expect(await Notification.count()).toBe(1);
  expect((await request(app).get(`/api/calendar/events/${id}`).set(headers(author))).body.data.reviewNote).toBe('Please confirm the venue.');
  expect((await request(app).get(`/api/calendar/events/${id}`).set(headers(outsider))).status).toBe(404);
  const revised = await update(id, author, { ...payload, revision: 1 });
  expect(revised.body.data).toMatchObject({ status: 'pending', reviewNote: '' });
  await update(id, moderator, { action: 'publish', revision: 2 });
  expect((await request(app).get(`/api/calendar/events/${id}`)).body.data.reviewNote).toBeUndefined();
  expect(await Notification.count()).toBe(2);
  await update(id, author, { action: 'cancel', revision: 3 });
  expect(await Notification.count()).toBe(2);
});

test('public benefit category and source expose official dates without creating location events', async () => {
  const period = 'start=2026-11-01T00:00:00Z&end=2026-12-10T00:00:00Z';
  const category = await request(app).get(`/api/calendar?${period}&category=benefits`);
  expect(category.status).toBe(200);
  expect(category.body.data).toHaveLength(5);
  expect(category.body.data.every(entry => entry.source === 'benefit' && entry.href.startsWith('/citizen-help/benefits#'))).toBe(true);
  const source = await request(app).get(`/api/calendar?${period}&source=benefit`);
  expect(source.body.data).toEqual(category.body.data);
  expect(await LocationEvent.count()).toBe(0);
  const scoped = await request(app).get(`/api/calendar?${period}&locationId=${town.id}&category=benefits`);
  expect(scoped.body.data).toEqual([]);
  const mine = await request(app).get(`/api/calendar?${period}&view=mine`).set(headers(author));
  expect(mine.body.data).toEqual([]);
});

test('merged source pagination preserves official deadlines alongside community entries', async () => {
  await LocationEvent.bulkCreate(Array.from({ length: 102 }, (_, i) => ({
    ...payload, start: '2026-11-25T12:00:00Z', end: '2026-11-25T13:00:00Z',
    locationId: town.id, authorId: author.id, title: `November event ${i}`, status: 'published',
  })));
  const period = 'start=2026-11-01T00:00:00Z&end=2026-12-10T00:00:00Z';
  const first = await request(app).get(`/api/calendar?${period}`);
  const second = await request(app).get(`/api/calendar?${period}&page=2`);
  const entries = [...first.body.data, ...second.body.data];
  expect(first.body.pagination.total).toBe(entries.length);
  expect(new Set(entries.map(entry => entry.id)).size).toBe(entries.length);
  expect(entries.filter(entry => entry.source === 'location-event')).toHaveLength(102);
  expect(entries.filter(entry => entry.source === 'benefit')).toHaveLength(5);
  expect(entries).toContainEqual(expect.objectContaining({ sourceId: 'gr-saint-nicholas-2026' }));
  expect(entries.map(entry => entry.start)).toEqual(entries.map(entry => entry.start).sort());
});

test('poll deadlines follow the source poll and respect visibility and location filters', async () => {
  const poll = values => Poll.create({ creatorId: author.id, title: 'Town poll', deadline: '2090-10-10T12:30:00Z', ...values });
  const local = await poll({ locationId: town.id });
  const linked = await poll({ title: 'Linked poll' });
  await LocationLink.create({ location_id: town.id, entity_type: 'poll', entity_id: linked.id });
  const elsewhere = await poll({ title: 'Unscoped poll' });
  await poll({ visibility: 'private', locationId: town.id });
  await poll({ visibility: 'locals_only', locationId: town.id });
  await poll({ status: 'archived' });
  await poll({ status: 'closed' });
  await poll({ deadline: null });
  const historical = await poll({ deadline: '2024-10-06T15:00:00Z', status: 'closed' });
  const url = '/api/calendar?start=2090-10-01T00:00:00Z&end=2090-11-01T00:00:00Z&category=polls';
  const response = await request(app).get(url).set(headers(moderator));
  expect(response.status).toBe(200);
  expect(response.body.data.map(entry => entry.sourceId)).toEqual([local.id, linked.id, elsewhere.id]);
  expect(response.body.data[0]).toMatchObject({
    source: 'poll-deadline', category: 'polls', href: `/polls/${local.id}`, timezone: 'UTC',
    start: '2090-10-10T12:30:00.000Z', end: '2090-10-10T12:30:00.001Z',
  });
  const scoped = await request(app).get(`${url}&complete=true&locationId=${parent.id}&descendants=true`);
  expect(scoped.body.data.map(entry => entry.sourceId)).toEqual([local.id, linked.id]);
  expect((await request(app).get(`${url}&locationId=${parent.id}`)).body.data).toEqual([]);
  expect((await request(app).get(`${url}&view=mine`).set(headers(author))).body.data).toEqual([]);
  expect((await request(app).get('/api/calendar?start=2024-10-01T00:00:00Z&end=2024-11-01T00:00:00Z&period=past&source=poll-deadline')).body.data[0].sourceId).toBe(historical.id);
  await local.update({ deadline: '2090-10-12T18:00:00Z' });
  const updated = await request(app).get(`${url}&source=poll-deadline`);
  expect(updated.body.data.at(-1)).toMatchObject({ sourceId: local.id, start: '2090-10-12T18:00:00.000Z' });
});

test('confirmed election dates are all-day entries with official source links', async () => {
  const url = '/api/calendar?start=2024-06-01T00:00:00Z&end=2024-07-01T00:00:00Z&category=elections';
  const response = await request(app).get(url);
  expect(response.body.data).toEqual([expect.objectContaining({
    source: 'election', category: 'elections', allDay: true, timezone: 'Europe/Athens',
    start: '2024-06-09T00:00:00.000Z', end: '2024-06-10T00:00:00.000Z',
    href: 'https://results.elections.europa.eu/en/greece/',
  })]);
  expect((await request(app).get(`${url}&locationId=${town.id}`)).body.data).toEqual([]);
});

test('Greek observances appear in the shared calendar and the Greece calendar', async () => {
  const url = '/api/calendar?start=2027-05-01T00:00:00Z&end=2027-06-01T00:00:00Z&complete=true';
  const expected = [
    expect.objectContaining({ source: 'greek-observance', sourceId: 'gr-saint-george-2027', category: 'name-days',
      start: '2027-05-03T00:00:00.000Z', end: '2027-05-04T00:00:00.000Z', allDay: true, timezone: 'Europe/Athens',
      titles: { el: 'Άγιος Γεώργιος (Γιώργος, Γεωργία)', en: 'Saint George (Giorgos, Georgia)', ro: 'Sfântul Gheorghe (Giorgos, Georgia)' },
      href: expect.stringMatching(/^https:/) }),
    expect.objectContaining({ sourceId: 'gr-mothers-day-2027', category: 'celebrations', start: '2027-05-09T00:00:00.000Z' }),
    expect.objectContaining({ sourceId: 'gr-easter-2027', category: 'celebrations', start: '2027-05-02T00:00:00.000Z' }),
  ];
  for (const filters of ['', `&locationId=${greece.id}`, `&locationIds=${greece.id}`, `&locationIds=${town.id}&categories=name-days,celebrations`]) {
    const response = await request(app).get(url + filters);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(expect.arrayContaining(expected));
  }
  const nameDays = await request(app).get(`${url}&category=name-days`);
  expect(nameDays.body.data).toContainEqual(expected[0]);
  expect(nameDays.body.data.every(entry => entry.category === 'name-days')).toBe(true);
  const celebrations = await request(app).get(`${url}&category=celebrations`);
  expect(celebrations.body.data).toEqual(expect.arrayContaining(expected.slice(1)));
  expect(celebrations.body.data.every(entry => entry.category === 'celebrations')).toBe(true);
  expect((await request(app).get(`${url}&locationId=${town.id}`)).body.data).toEqual([]);
  expect((await request(app).get(`${url}&view=mine`).set(headers(author))).body.data).toEqual([]);
});

test('calendar shows the May Day observance and confirmed transferred public holiday separately', async () => {
  for (const [year, expectedDays] of [[2024, ['05-01', '05-07']], [2027, ['05-01']]]) {
    const url = `/api/calendar?start=${year}-05-01T00:00:00Z&end=${year}-06-01T00:00:00Z&category=celebrations`;
    const response = await request(app).get(url);
    const mayDays = response.body.data.filter(entry => entry.sourceId.startsWith('gr-may-day'));
    expect(mayDays.map(entry => entry.start.slice(5, 10))).toEqual(expectedDays);
  }
});

test('Patras and Tinos observances follow their local calendars and location subscriptions', async () => {
  const region = await Location.create({ name: 'Western Greece', slug: 'calendar-western-greece', type: 'prefecture', parent_id: greece.id });
  const patras = await Location.create({ name: 'Patras', slug: 'greece-west-greece-patras', type: 'municipality', parent_id: region.id });
  const city = await Location.create({ name: 'Municipality of Patras', slug: 'greece-western-greece-official-dimos-patreon', type: 'municipality', parent_id: region.id });
  const tinos = await Location.create({ name: 'Tinos', slug: 'greece-south-aegean-dimos-tinoy', type: 'municipality', parent_id: greece.id });
  const march = '/api/calendar?start=2027-03-01T00:00:00Z&end=2027-04-01T00:00:00Z';
  const parade = expect.objectContaining({ sourceId: 'gr-patras-carnival-parade-2027', start: '2027-03-14T00:00:00.000Z' });
  for (const location of [city, patras]) {
    const response = await request(app).get(`${march}&locationId=${location.id}`);
    expect(response.body.data).toEqual([parade]);
    expect(response.body.data[0].locationId).toBe(location.id);
  }
  const regional = await request(app).get(`${march}&locationId=${region.id}&descendants=true`);
  expect(regional.body.data).toEqual([parade]);
  expect((await request(app).get(`${march}&locationIds=${patras.id},${city.id}`)).body.data).toEqual([parade]);
  expect((await request(app).get(`${march}&locationId=${tinos.id}`)).body.data).toEqual([]);
  expect((await request(app).get(`${march}&localEvents=account`)).body.data).not.toContainEqual(parade);
  for (const year of [2027, 2028]) {
    const response = await request(app).get(`/api/calendar?start=${year}-08-01T00:00:00Z&end=${year}-09-01T00:00:00Z&locationId=${tinos.id}`);
    expect(response.body.data).toEqual([expect.objectContaining({ sourceId: `gr-tinos-pilgrimage-${year}`, start: `${year}-08-15T00:00:00.000Z`, locationId: tinos.id })]);
  }
});

test('manual observances use the regular publishing flow and show nationwide only when assigned to Greece', async () => {
  const event = await create(author, { title: 'Special observance', locationId: greece.id, category: 'name-days' });
  expect(event.status).toBe(201);
  expect(event.body.data.status).toBe('pending');
  const url = `/api/calendar?${range}&localEvents=account&category=name-days&source=location-event`;
  expect((await request(app).get(url)).body.data).toEqual([]);
  expect((await update(event.body.data.id, moderator, { action: 'publish', revision: 0 })).status).toBe(200);
  expect((await request(app).get(url)).body.data).toEqual([expect.objectContaining({ title: 'Special observance', locationId: greece.id })]);

  const local = await create(moderator, { title: 'Town celebration', category: 'celebrations' });
  expect(local.status).toBe(201);
  const celebrations = `/api/calendar?${range}&category=celebrations&source=location-event`;
  expect((await request(app).get(`${celebrations}&localEvents=account`)).body.data).toEqual([]);
  expect((await request(app).get(`${celebrations}&locationId=${town.id}`)).body.data).toEqual([expect.objectContaining({ title: 'Town celebration' })]);
});

test('Greek name days follow fixed and Easter-dependent dates and Athens day boundaries', async () => {
  for (const [year, day] of [[2026, '04-23'], [2006, '04-24']]) {
    const response = await request(app).get(`/api/calendar?start=${year}-04-01T00:00:00Z&end=${year}-05-01T00:00:00Z&category=name-days`);
    const george = response.body.data.filter(entry => entry.sourceId === `gr-saint-george-${year}`);
    expect(george).toEqual([expect.objectContaining({ start: `${year}-${day}T00:00:00.000Z` })]);
  }
  const crossedYear = await request(app).get('/api/calendar?start=2026-12-29T00:00:00Z&end=2027-01-03T00:00:00Z&category=name-days');
  expect(crossedYear.body.data).toContainEqual(expect.objectContaining({ sourceId: 'gr-saint-basil-2027' }));
  const todayInAthens = await request(app).get('/api/calendar?start=2026-12-06T21:59:00Z&end=2026-12-07T01:00:00Z&period=upcoming&category=name-days');
  expect(todayInAthens.body.data).toEqual([expect.objectContaining({ sourceId: 'gr-saint-nicholas-2026' })]);
  const tomorrowInAthens = await request(app).get('/api/calendar?start=2026-12-06T22:00:00Z&end=2026-12-07T01:00:00Z&period=upcoming&category=name-days');
  expect(tomorrowInAthens.body.data).toEqual([]);
});

test('family celebrations use the correct Sunday when a month starts on Sunday', async () => {
  for (const [month, id, day] of [['2022-05', 'gr-mothers-day-2022', 8], ['2025-06', 'gr-fathers-day-2025', 15]]) {
    const response = await request(app).get(`/api/calendar?start=${month}-01T00:00:00Z&end=${month}-28T00:00:00Z&category=celebrations`);
    expect(response.body.data).toContainEqual(expect.objectContaining({ sourceId: id, start: `${month}-${String(day).padStart(2, '0')}T00:00:00.000Z` }));
  }
});

test('next event searches by displayed date across months, skipping cancellations', async () => {
  await LocationEvent.bulkCreate([
    { title: 'Cancelled meeting', status: 'cancelled', start: '2026-11-02T12:00:00Z', end: '2026-11-02T13:00:00Z' },
    { title: 'December in Athens', status: 'published', start: '2026-11-30T22:00:00Z', end: '2026-11-30T23:00:00Z' },
    { title: 'November in Los Angeles', status: 'published', timezone: 'America/Los_Angeles', start: '2026-12-01T00:30:00Z', end: '2026-12-01T01:00:00Z' },
  ].map(values => ({ ...payload, locationId: town.id, authorId: author.id, ...values })));
  const url = `/api/calendar/next?from=2026-11-01&category=meeting&locationId=${parent.id}`;
  expect((await request(app).get(`${url}&descendants=true`)).body).toEqual({ success: true, day: '2026-11-30' });
  expect((await request(app).get(url)).body).toEqual({ success: true, day: null });
  expect((await request(app).get('/api/calendar/next?from=2026-02-30')).status).toBe(400);
  expect((await request(app).get('/api/calendar/next?from=2026-11-01&view=mine')).status).toBe(401);
});
