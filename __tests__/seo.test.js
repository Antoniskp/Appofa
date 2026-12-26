import { pageMetadata, serializeJsonLd, SITE_URL } from '@/lib/seo';
import sitemap from '@/app/sitemap';
import { generateMetadata as quizMetadata } from '@/app/quiz/page';
import { generateMetadata as democracyMetadata } from '@/app/(statics)/amesi-dimokratia/page';
import robots from '@/app/robots';
import { generateMetadata as newsMetadata } from '@/app/news/[id]/page';
import { generateMetadata as articleMetadata } from '@/app/articles/[id]/page';
import SuggestionPage, { generateMetadata as suggestionMetadata } from '@/app/suggestions/[id]/page';
import { generateMetadata as positionMetadata } from '@/app/positions/[id]/page';
import { generateMetadata as pollMetadata } from '@/app/polls/[id]/page';
import { generateMetadata as personMetadata } from '@/app/persons/[slug]/layout';
import { generateMetadata as locationMetadata } from '@/app/locations/[slug]/layout';
import { generateMetadata as organizationMetadata } from '@/app/organizations/[slug]/layout';
import { generateMetadata as videoMetadata } from '@/app/videos/[id]/page';
import { newsFeedMetadata } from '@/app/news/(feed)/news-feed';
import { getNewsCategoryHref, newsCategories } from '@/lib/utils/newsCategories';
import { getCanonicalEditorialArticle } from '@/lib/api/editorial-server';
import { metadata as mps } from '@/app/parliamentarians/page';
import { metadata as meps } from '@/app/europarliamentarians/page';

jest.mock('@/components/political/ParliamentarianDirectory', () => () => null);
jest.mock('@/app/europarliamentarians/GreekMepDirectory', () => () => null);

jest.mock('@/app/news/[id]/NewsDetailClient', () => () => null);
jest.mock('@/app/articles/[id]/ArticleDetailClient', () => () => null);
jest.mock('@/app/suggestions/[id]/SuggestionDetailClient', () => () => null);
jest.mock('@/app/positions/[id]/PositionDetailClient', () => () => null);
jest.mock('@/app/polls/[id]/PollDetailClient', () => () => null);
jest.mock('next-intl/server', () => ({ getLocale: async () => 'el', getTranslations: async () => (key) => key }));

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

test('only the homepage replaces the default news preview with the square Appofasi logo', () => {
  const home = pageMetadata('Appofasi', 'Home', '/');
  const url = `${SITE_URL}/images/branding/appofa-app-icon.png`;
  expect(home.openGraph.images).toEqual([{ url, width: 1024, height: 1024, alt: 'Appofasi' }]);
  expect(home.twitter).toMatchObject({ card: 'summary', images: [url] });
  expect(pageMetadata('News', 'Latest news', '/news').openGraph.images[0].url)
    .toBe(`${SITE_URL}/images/branding/news default.png`);
});

test('page metadata and crawler discovery use the same origin', () => {
  const metadata = pageMetadata('News', 'Latest news', '/news');
  expect(metadata.alternates).toEqual({ canonical: `${SITE_URL}/news` });
  expect(metadata.openGraph.url).toBe(metadata.alternates.canonical);
  expect(metadata.twitter.description).toBe('Latest news');
  expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`);
});

test('structured data cannot terminate its script element', () => {
  const payload = { headline: '</script><script>alert(1)</script>' };
  expect(serializeJsonLd(payload)).not.toContain('<');
  expect(JSON.parse(serializeJsonLd(payload))).toEqual(payload);
});

test.each([newsMetadata, articleMetadata])('article metadata resolves promised route parameters', async (generate) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({
    data: { article: { id: 42, title: 'Public transport', summary: 'Better buses' } },
  }) });
  const result = await generate({ params: Promise.resolve({ id: '42-public-transport' }) });
  expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/articles\/42$/);
  expect(result.title).toBe('Public transport');
  expect(result.alternates.canonical).toContain('/42-public-transport');
});

test('suggestion metadata resolves promised parameters', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({
    data: { id: 17, title: 'Safer streets', body: 'More crossings' },
  }) });
  const result = await suggestionMetadata({ params: Promise.resolve({ id: '17' }) });
  expect(result.alternates.canonical).toBe(`${SITE_URL}/suggestions/17`);
  expect(result.title).toBe('Safer streets');
  const page = await SuggestionPage({ params: Promise.resolve({ id: '17' }) });
  expect(page.props.children[1].props.initialSuggestion).toMatchObject({ id: 17, body: 'More crossings' });
});

test.each([
  ['articles', articleMetadata], ['news', newsMetadata], ['videos', videoMetadata],
])('%s keeps the public detail canonical during an API outage', async (section, generate) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
  const slug = '369-φόρος-στην-παραγουάη';
  for (const id of [slug, encodeURIComponent(slug)]) {
    const metadata = await generate({ params: Promise.resolve({ id }) });
    expect(metadata.alternates.canonical).toBe(`${SITE_URL}/${section}/${encodeURIComponent(slug)}`);
  }
  for (const id of ['369', '369-%ZZ', '369-a%2Fb']) {
    expect((await generate({ params: { id } })).alternates).toBeNull();
  }
});

test.each([
  [positionMetadata, { id: '106' }, '/positions/106'],
  [pollMetadata, { id: '42-vote' }, '/polls/42-vote'],
  [suggestionMetadata, { id: '5' }, '/suggestions/5'],
  [locationMetadata, { slug: 'lixouri' }, '/locations/lixouri'],
  [organizationMetadata, { slug: 'public-org' }, '/organizations/public-org'],
  [personMetadata, { slug: 'profile' }, '/persons/profile'],
])('keeps canonical metadata after a failed public fetch for %j %j', async (generate, params, path) => {
  global.fetch = jest.fn().mockRejectedValue(new Error('timeout'));
  const metadata = await generate({ params: Promise.resolve(params) });
  expect(metadata.alternates.canonical).toBe(SITE_URL + path);
  expect(global.fetch.mock.calls[0][1].signal).toBeDefined();
});

test('the direct democracy guide is discoverable at its canonical URL', async () => {
  global.fetch = jest.fn(async () => ({ ok: false }));
  const metadata = await democracyMetadata();
  const canonical = `${SITE_URL}/amesi-dimokratia`;
  expect(metadata.alternates.canonical).toBe(canonical);
  expect(metadata.openGraph.url).toBe(canonical);
  expect((await sitemap()).map(entry => entry.url)).toContain(canonical);
});

test('video metadata and the sitemap use the same detail URL', async () => {
  const video = { id: 42, title: 'Public transport', type: 'video', summary: 'Better buses' };
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => ({ data: new URL(url).pathname === '/api/articles/42'
      ? { article: video }
      : { articles: [video] } }),
  }));

  const metadata = await videoMetadata({ params: Promise.resolve({ id: '42-public-transport' }) });
  const canonical = `${SITE_URL}/videos/42-public-transport`;
  expect(metadata.title).toBe(video.title);
  expect(metadata.alternates.canonical).toBe(canonical);
  expect((await sitemap()).map(entry => entry.url)).toContain(canonical);
});

test('a renamed video redirects once to the fresh title without caching the redirect permanently', async () => {
  const article = { id: 42, title: 'New title', type: 'video' };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ data: { article } }),
  });
  await expect(getCanonicalEditorialArticle('videos', { id: '42-old-title' }, { t: '30' }))
    .rejects.toMatchObject({ digest: expect.stringContaining(';/videos/42-new-title?t=30;307;') });
  await expect(getCanonicalEditorialArticle('videos', { id: '42-new-title' })).resolves.toEqual(article);
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/articles/42'), expect.objectContaining({ cache: 'no-store' }));
});

test('editorial aliases use one permanent redirect and retain repeated query parameters', async () => {
  const article = { id: 42, title: 'Δημόσιες συγκοινωνίες', type: 'news' };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ data: { article } }),
  });
  const params = Promise.resolve({ id: '42-old-title' });
  const canonical = `/news/42-${encodeURIComponent('δημόσιες-συγκοινωνίες')}`;
  expect((await articleMetadata({ params })).alternates.canonical).toBe(SITE_URL + canonical);
  await expect(getCanonicalEditorialArticle('articles', params, Promise.resolve({ utm_source: ['a', 'b'] })))
    .rejects.toMatchObject({ digest: expect.stringContaining(`;${canonical}?utm_source=a&utm_source=b;308;`) });
  for (const id of [canonical.split('/').at(-1), decodeURIComponent(canonical.split('/').at(-1))]) {
    await expect(getCanonicalEditorialArticle('news', Promise.resolve({ id }))).resolves.toEqual(article);
  }
});

test('a missing editorial item returns not found while a temporary API failure allows recovery', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce({ ok: false, status: 503 });
  await expect(getCanonicalEditorialArticle('articles', Promise.resolve({ id: '40' })))
    .rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  await expect(getCanonicalEditorialArticle('articles', Promise.resolve({ id: '41' }))).resolves.toBeNull();
});

test('the sitemap includes both price guides and only public organizations', async () => {
  global.fetch = jest.fn(async input => {
    const url = new URL(input);
    if (url.pathname !== '/api/organizations') return { ok: true, json: async () => ({}) };
    expect(url.searchParams.get('publicOnly')).toBe('true');
    return { ok: true, json: async () => ({
      data: { organizations: [
        { id: 1, slug: 'public-organization', isPublic: true },
        { id: 2, slug: 'private-organization', isPublic: false },
      ] },
    }) };
  });
  const urls = (await sitemap()).map(({ url }) => url);
  expect(urls).toEqual(expect.arrayContaining([
    `${SITE_URL}/organizations/public-organization`,
    `${SITE_URL}/price-comparison/telecom`,
    `${SITE_URL}/price-comparison/energy`,
  ]));
  expect(urls).not.toContain(`${SITE_URL}/organizations/private-organization`);
});

test('sitemap follows capped API pages, deduplicates and omits unknown dates', async () => {
  global.fetch = jest.fn(async (input) => {
    const url = new URL(input);
    if (url.pathname !== '/api/suggestions') return { ok: true, json: async () => ({}) };
    const page = Number(url.searchParams.get('page'));
    return { ok: true, json: async () => ({
      data: page === 1
        ? [{ id: 1, updatedAt: '2026-01-01' }]
        : [{ id: 1, updatedAt: '2026-01-01' }, { id: 2, updatedAt: 'invalid' }],
      pagination: { totalPages: 2 },
    }) };
  });
  const entries = await sitemap();
  expect(entries.filter((entry) => entry.url === `${SITE_URL}/suggestions/1`)).toHaveLength(1);
  expect(entries.find((entry) => entry.url === `${SITE_URL}/suggestions/2`)).not.toHaveProperty('lastModified');
  expect(entries.find((entry) => entry.url === `${SITE_URL}/`)).not.toHaveProperty('lastModified');
  expect(entries.some((entry) => entry.url === `${SITE_URL}/analyses`)).toBe(true);
  expect(global.fetch.mock.calls.some(([url]) => url.includes('page=2'))).toBe(true);
});

test('quiz previews use the public invitation card', async () => {
  const metadata = await quizMetadata();
  expect(metadata.alternates.canonical).toBe(SITE_URL + '/quiz');
  expect(metadata.openGraph.images[0]).toMatchObject({ url: SITE_URL + '/quiz/card/el', width: 1200, height: 630 });
  expect(metadata.twitter.images).toEqual([SITE_URL + '/quiz/card/el']);
});

test('representative directories share their canonical URLs with previews and the sitemap', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  const urls = (await sitemap()).map(entry => entry.url);
  for (const [path, metadata] of [['/parliamentarians', mps], ['/europarliamentarians', meps]]) {
    const url = SITE_URL + path;
    expect(metadata.alternates.canonical).toBe(url);
    expect(metadata.openGraph).toMatchObject({ url, title: metadata.title });
    expect(metadata.twitter.title).toBe(metadata.title);
    expect(urls.filter(item => item === url)).toHaveLength(1);
  }
});

test('sitemap retains public static routes during API outages', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  const entries = await sitemap();
  expect(entries.some((entry) => entry.url === `${SITE_URL}/suggestions`)).toBe(true);
  expect(entries.some((entry) => entry.url === `${SITE_URL}/quiz`)).toBe(true);
  for (const route of [
    'invitations', 'political-leaders', 'creators', 'reporters', 'technologists', 'economists', 'legal-professionals',
    'worthy-citizens', 'manifest-supporters', 'independents', 'platform/features', 'platform/install-app', 'platform/cost',
  ]) {
    expect(entries.some((entry) => entry.url === `${SITE_URL}/${route}`)).toBe(true);
  }
  const newInvitations = entries.filter(entry => entry.url.startsWith(`${SITE_URL}/invitations/`));
  expect(newInvitations).toHaveLength(10);
  expect(newInvitations.map(entry => entry.url)).toContain(`${SITE_URL}/invitations/citizens`);
  expect(entries.every((entry) => !entry.lastModified)).toBe(true);
});

test('sitemap supports offset-based location pagination', async () => {
  global.fetch = jest.fn(async (input) => {
    const url = new URL(input);
    if (url.pathname !== '/api/locations') return { ok: true, json: async () => ({}) };
    const offset = Number(url.searchParams.get('offset'));
    return { ok: true, json: async () => ({
      locations: [{ id: offset + 1, slug: `place-${offset + 1}` }],
      pagination: { total: 51, offset, limit: 50 },
    }) };
  });
  const entries = await sitemap();
  expect(entries.some((entry) => entry.url === `${SITE_URL}/locations/place-51`)).toBe(true);
});

test('news archives use their own canonical URLs and exclude filtered searches from indexing', async () => {
  const category = newsCategories[0];
  const archive = await newsFeedMetadata({ page: '2' }, category);
  expect(archive.alternates.canonical).toBe(SITE_URL + getNewsCategoryHref(category.value, { page: 2 }));
  expect(archive.robots).toBeUndefined();
  const filtered = await newsFeedMetadata({ page: '2', search: 'transport' }, category);
  expect(filtered.robots).toEqual({ index: false, follow: true });
  expect(filtered.alternates.canonical).toBe(SITE_URL + getNewsCategoryHref(category.value));
});

test('sitemap lists public position details by position ID and includes news categories', async () => {
  global.fetch = jest.fn(async (input) => {
    const url = new URL(input);
    if (url.pathname !== '/api/positions/sitemap') return { ok: true, json: async () => ({}) };
    const page = Number(url.searchParams.get('page'));
    return { ok: true, json: async () => ({
      data: { positions: [{ id: page + 40, updatedAt: '2026-12-01' }], pagination: { totalPages: 2 } },
    }) };
  });
  const sitemapEntries = await sitemap();
  expect(sitemapEntries).toEqual(expect.arrayContaining([
    expect.objectContaining({ url: `${SITE_URL}/positions/41`, lastModified: new Date('2026-12-01') }),
    expect.objectContaining({ url: `${SITE_URL}/positions/42` }),
    expect.objectContaining({ url: SITE_URL + getNewsCategoryHref(newsCategories[0].value) }),
  ]));
});
