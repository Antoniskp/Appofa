const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { User } = require('../src/models');
const router = require('../src/routes/legalLibraryRoutes');

jest.mock('../src/models', () => ({ User: { findByPk: jest.fn() } }));
jest.mock('../src/services/ipAccessService', () => ({}));

const app = express();
app.use('/api/laws', router);

const originalOrigin = process.env.LAW_LIBRARY_BASE_URL;
const originalLegacyCollection = process.env.LAW_LIBRARY_LEGACY_SHARED_COLLECTION;
const token = jwt.sign({ id: 1, sessionVersion: '0' }, process.env.JWT_SECRET);
const signedIn = path => request(app).get('/api/laws' + path).set('Cookie', 'auth_token=' + token);
const statusResponse = (sourceSearch = true) => Response.json({
  storageEngine: 'Neo4j',
  sourceSearch,
  databasePath: 'private-path',
  stats: { documents: 82 },
});

let port = 45000;

beforeEach(() => {
  process.env.LAW_LIBRARY_BASE_URL = 'http://127.0.0.1:' + port++;
  delete process.env.LAW_LIBRARY_LEGACY_SHARED_COLLECTION;
  User.findByPk.mockResolvedValue({ id: 1, emailVerified: true, sessionVersion: '0' });
  jest.spyOn(global, 'fetch').mockImplementation(async () => statusResponse());
});

afterEach(() => {
  if (originalOrigin === undefined) delete process.env.LAW_LIBRARY_BASE_URL;
  else process.env.LAW_LIBRARY_BASE_URL = originalOrigin;
  if (originalLegacyCollection === undefined) delete process.env.LAW_LIBRARY_LEGACY_SHARED_COLLECTION;
  else process.env.LAW_LIBRARY_LEGACY_SHARED_COLLECTION = originalLegacyCollection;
  jest.restoreAllMocks();
  User.findByPk.mockReset();
});

test('exposes only a cached availability flag to signed-out visitors', async () => {
  await request(app).get('/api/laws/availability').expect(200, { online: true });
  await request(app).get('/api/laws/availability').expect(200, { online: true });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(User.findByPk).not.toHaveBeenCalled();
});

test('requires a live, email-verified session for the reader, assets and data', async () => {
  await request(app).get('/api/laws/view').expect(302).expect('Location', '/login?next=%2Flaws');
  await request(app).get('/api/laws/view?law=law:1:2020&unit=unit:1').expect(302)
    .expect('Location', '/login?next=' + encodeURIComponent('/laws#law=law%3A1%3A2020&unit=unit%3A1'));
  await request(app).get('/api/laws/view/app.js').expect(401).expect('Cache-Control', 'private, no-store');
  await request(app).get('/api/laws/document?id=law:1:2020').expect(401);
  User.findByPk.mockResolvedValue({ id: 1, role: 'admin', isVerified: true, emailVerified: false, sessionVersion: '0' });
  await signedIn('/view').expect(302).expect('Location', '/profile#email-verification');
  await signedIn('/documents').expect(403);
  User.findByPk.mockResolvedValue({ id: 1, emailVerified: true, sessionVersion: '1' });
  await signedIn('/documents').expect(401);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('opens the online reader and limits verified accounts to read-only content', async () => {
  global.fetch.mockImplementation(async url => {
    if (url.pathname === '/api/laws/status') return statusResponse();
    if (url.pathname === '/laws') return new Response('<title>Appofasistis</title>', { headers: { 'Content-Type': 'text/html' } });
    if (url.pathname === '/laws/app.js') {
      return new Response("const tabs = [['overview', 'Overview'], ['notes', 'Notes']];", {
        headers: { 'Content-Type': 'text/javascript' },
      });
    }
    if (url.pathname === '/laws/topicGuides.js') {
      return new Response('const guides = {};', { headers: { 'Content-Type': 'text/javascript' } });
    }
    if (url.pathname === '/api/laws/documents') return Response.json({ items: [], total: 0 });
    return Response.json({
      document: { title: 'Law' }, sourceText: 'Law text', units: [], references: [], incoming: [],
      attachments: [{ id: 'file', local_file: 'private-name.pdf' }],
      annotation: { notes: 'Private note' }, revisions: [{ notes: 'Private revision' }],
    });
  });
  const reader = await signedIn('/view').expect(200).expect('Cache-Control', 'private, no-store').expect('<title>Appofasistis</title>');
  const policy = reader.headers['content-security-policy'];
  expect(policy.split('; ').filter(rule => /^(default|style|script)-src/.test(rule))).toEqual([
    "default-src 'self'",
    "style-src-elem 'self' 'sha256-ZzewhgBFITQeUHvM5w6+OEK1cxiNvPd1ERZK8Kga1C8='",
  ]);
  await signedIn('/view/app.js').expect(200).expect("const tabs = [['overview', 'Overview']];");
  await signedIn('/view/topicGuides.js').expect(200).expect('const guides = {};');
  const status = await signedIn('/status').expect(200);
  expect(status.body).not.toHaveProperty('databasePath');
  expect(status.body.stats).not.toHaveProperty('lawsWithText');
  const document = await signedIn('/document?id=law%3A1%3A2020').expect(200);
  expect(document.body).toMatchObject({
    sourceText: 'Law text', annotation: { notes: '' }, revisions: [], participation: true,
    attachments: [{ id: 'file', local_file: true }],
  });
  expect(global.fetch.mock.calls.at(-1)[0].searchParams.get('id')).toBe('law:1:2020');
  expect(global.fetch.mock.calls.at(-1)[0].searchParams.get('scope')).toBe('source');
  expect(global.fetch.mock.calls.at(-1)[1]).not.toHaveProperty('headers');
  await signedIn('/documents?q=law&scope=personal').expect(200);
  expect(global.fetch.mock.calls.at(-1)[0].searchParams.get('scope')).toBe('source');
  expect(global.fetch.mock.calls.at(-1)[0].searchParams.get('q')).toBe('law');
  await request(app).post('/api/laws/import').set('Cookie', 'auth_token=' + token).expect(404);
  await signedIn('/backups/greek-laws-private.json').expect(404);
  expect(global.fetch).toHaveBeenCalledTimes(6);
});

test.each([
  {
    homeElement: 'button',
    nav: '<button class="nav-item active" data-view="sources">Αρχική</button>',
    workerAiLink: '<a class="nav-item local-ai-link" id="local-ai-link" href="http://127.0.0.1:3010/" hidden>Local AI</a>',
  },
  {
    homeElement: 'anchor',
    nav: '<a class="nav-item active" href="#sources" data-view="sources" aria-current="page">Αρχική</a>',
    workerAiLink: '<a class="nav-item local-ai-link" href="/laws/ai/" data-local-ai hidden>Local AI</a>',
  },
])('links both reader logos and shows the admin AI shortcut after the home $homeElement', async ({ nav, workerAiLink }) => {
  let html = `<aside class="sidebar"><a class="brand" href="/" aria-label="Appofasistis αρχική">Appofasistis</a>
    <nav>${nav}${workerAiLink}</nav></aside><main><header class="topbar">Νομοθεσία</header></main>`;
  global.fetch.mockImplementation(async url => url.pathname === '/laws'
    ? new Response(html, { headers: { 'Content-Type': 'text/html' } })
    : statusResponse());

  const reader = await signedIn('/view').expect(200).expect('Cache-Control', 'private, no-store');
  expect(reader.text).toContain('<a class="brand" href="/laws#sources" aria-label="Appofasistis αρχική">');
  expect(reader.text).toContain('<a class="appofasi-home" href="/" aria-label="Appofasi αρχική">');
  expect(reader.text).toContain('<img src="/images/branding/appofasi-high-resolution-logo-transparent.png"');
  expect(reader.text).not.toContain('local-ai-link');

  User.findByPk.mockResolvedValue({ id: 1, role: 'admin', emailVerified: true, sessionVersion: '0' });
  for (const workerHtml of [html, html.replace(workerAiLink, '')]) {
    html = workerHtml;
    const adminReader = await signedIn('/view').expect(200).expect('Cache-Control', 'private, no-store');
    expect(adminReader.text).toContain(`${nav}<a class="nav-item local-ai-link" id="local-ai-link" href="http://127.0.0.1:3010/" target="_blank" rel="noopener noreferrer">`);
    expect(adminReader.text.match(/class="nav-item local-ai-link"/g)).toHaveLength(1);
  }
});

test('checks for an outage again when a verified user opens the reader', async () => {
  await request(app).get('/api/laws/availability').expect(200, { online: true });
  global.fetch.mockRejectedValue(new Error('Worker offline'));
  await signedIn('/view').expect(503);
  await request(app).get('/api/laws/availability').expect(200, { online: false });
});

test('keeps search offline when the worker cannot exclude private annotations', async () => {
  global.fetch.mockImplementation(async () => statusResponse(false));
  await request(app).get('/api/laws/availability').expect(200, { online: false });
  await signedIn('/documents?q=notes').expect(503);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('passes law coverage counts through without private fields or invented legacy zeros', async () => {
  const coverage = { lawsWithText: 24, lawsWithLimits: 3, lawsMetadataOnly: 12, lawsWithScan: 0 };
  global.fetch.mockImplementation(async () => Response.json({
    storageEngine: 'Neo4j', sourceSearch: true,
    stats: { documents: 36, laws: 36, ...coverage, notes: 'private' },
  }));
  const { body } = await signedIn('/status').expect(200);
  expect(body.stats).toMatchObject(coverage);
  expect(body.stats).not.toHaveProperty('notes');
});

test('serves the progress snapshot with issue membership, limited text and first text dates', async () => {
  const snapshot = {
    years: [{ year: 1833, series: 'Α', total: 1 }],
    issues: [{ year: 1833, series: 'Α', issue: 8, inCatalogue: true, documents: [{ id: 'a', hasText: true }] }],
    collection: [{ id: 'a', title: 'Act', kind: 'source_excerpt', firstTextDay: '2026-03-30' }],
  };
  global.fetch.mockImplementation(async url => {
    if (url.pathname === '/api/laws/gazettes') return Response.json(snapshot);
    return statusResponse();
  });
  await request(app).get('/api/laws/gazettes').expect(401);
  await signedIn('/gazettes').expect(200).expect('Cache-Control', 'private, no-store').expect(snapshot);
});
