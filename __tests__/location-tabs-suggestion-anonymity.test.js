/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, KeyboardEvent */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, prefetch: _prefetch, ...props }) => React.createElement('a', { href, ...props }, children),
  };
});

jest.mock('next/navigation', () => ({ useRouter: () => ({}) }));
jest.mock('@/lib/api', () => ({
  locationAPI: { getById: jest.fn(), getLocationEntities: jest.fn() },
}));

jest.mock('@/components/user/UserRow', () => () => null);
jest.mock('@/components/ui/LoginLink', () => ({ children }) => React.createElement('span', null, children));
jest.mock('@/components/locations/LocationElectionsTab', () => () => null);

const LocationTabs = require('../components/locations/LocationTabs').default;
const { MunicipalUpdates } = require('../components/locations/LocationTabs');

test('municipal updates count items in the selected area and preserve author privacy', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const onChange = jest.fn();
  const location = { id: 1, name: 'Ιθάκη' };
  const items = [
    { id: 1, type: 'news', title: 'News', hideAuthor: true, author: { username: 'secret' } },
    { id: 2, type: 'analysis', title: 'Other area', location: { id: 2, name: 'Βαθύ' } },
  ];
  await act(async () => root.render(React.createElement(MunicipalUpdates, { items, location, scope: '1', onChange })));
  expect([...container.querySelectorAll('button')].map(button => button.textContent)).toEqual([
    'Όλα (1)', 'Ειδήσεις (1)', 'Άρθρα (0)',
  ]);
  expect(container.textContent).not.toContain('secret');
  expect(container.textContent).not.toContain('Other area');
  expect(container.querySelector('article a').getAttribute('href')).toMatch(/^\/news\//);
  await act(async () => container.querySelectorAll('button')[1].click());
  expect(onChange).toHaveBeenCalledWith('news', '1');
  await act(async () => root.unmount());
});

test('updates separate trending from newest and link to the filtered archive', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const items = Array.from({ length: 8 }, (_, id) => ({
    id, type: 'news', title: 'Story ' + id, publishedAt: '2026-01-0' + (id + 1), recentComments: id < 3 ? id + 1 : 0,
  }));
  const props = { items, location: { id: 1, slug: 'ithaca' }, filter: 'news', counts: { news: 72 } };
  await act(() => root.render(React.createElement(MunicipalUpdates, props)));
  expect([...container.querySelectorAll('article h3')].map(h => h.textContent))
    .toEqual([2, 1, 0, 7, 6, 5].map(id => 'Story ' + id));
  expect(container.textContent).toContain('(72)');
  expect(container.querySelector('a[href="/locations/ithaca/updates?filter=news"]')).toBeTruthy();
  await act(() => root.render(React.createElement(MunicipalUpdates, { ...props, archive: true })));
  expect(container.querySelectorAll('article')).toHaveLength(8);
  await act(() => root.unmount());
});

test('the archive requests a single location page and keeps its filter when paging', async () => {
  const { locationAPI } = require('@/lib/api');
  const UpdatesArchive = require('../app/locations/[slug]/updates/UpdatesArchive').default;
  locationAPI.getById.mockResolvedValue({ location: { id: 5, name: 'Ithaca', slug: 'ithaca' } });
  locationAPI.getLocationEntities.mockResolvedValue({
    success: true, updateLimit: 12, updateCounts: { all: 30, news: 25, articles: 5 },
    articles: [{ id: 17, type: 'news', title: 'Local story' }],
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(UpdatesArchive, { slug: 'ithaca', page: 2, filter: 'news' })));
  expect(locationAPI.getLocationEntities).toHaveBeenCalledWith(5, {
    entity_type: 'article', updates: 'archive', filter: 'news', page: 2,
  });
  expect(container.textContent).toContain('Local story');
  expect([...container.querySelectorAll('nav a')].map(link => link.getAttribute('href'))).toEqual([
    '/locations/ithaca/updates?filter=news&page=1', '/locations/ithaca/updates?filter=news&page=3',
  ]);
  await act(async () => root.unmount());
});

test('municipal videos show saved thumbnails in place of placeholder banners and keep custom covers', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const video = { type: 'video', title: 'Ithaca', sourceMeta: { thumbnailUrl: '/uploads/tiktok-covers/ithaca.webp' } };
  const items = [
    { ...video, id: 1, bannerImageUrl: '/images/branding/news default.png' },
    { ...video, id: 2, bannerImageUrl: '/images/branding/news%20default.png' },
    { ...video, id: 3, bannerImageUrl: '/uploads/custom.webp' },
  ];
  try {
    await act(() => root.render(React.createElement(MunicipalUpdates, { items, location: { id: 1, name: 'Ιθάκη' } })));
    expect([...container.querySelectorAll('article img')].map(img => img.getAttribute('src')))
      .toEqual([video.sourceMeta.thumbnailUrl, video.sourceMeta.thumbnailUrl, '/uploads/custom.webp']);
  } finally {
    await act(() => root.unmount());
  }
});

describe('LocationTabs suggestion anonymity', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('shows anonymous metadata for hidden suggestion creators', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(LocationTabs, {
        activeTab: 'suggestions',
        onTabChange: () => {},
        activePolls: [],
        newsArticles: [],
        regularArticles: [],
        entities: { usersCount: 0, users: [], unclaimedCount: 0, unclaimed: [] },
        suggestions: [
          {
            id: 11,
            title: 'Κρυφή πρόταση',
            body: 'Σύντομη περιγραφή',
            type: 'idea',
            status: 'open',
            hideCreator: true,
            author: null,
            createdAt: '2026-05-18T00:00:00.000Z',
          },
        ],
        isAuthenticated: false,
        locationIdentifier: 'attica',
        TAB_LABELS: {
          polls: 'Polls',
          news: 'News',
          articles: 'Articles',
          users: 'Users',
          unclaimed: 'Unclaimed',
          suggestions: 'Suggestions',
          elections: 'Elections',
        },
        visibleTabs: ['suggestions'],
        loading: false,
      }));
    });

    expect(container.textContent).toContain('από Ανώνυμος');

    await act(async () => {
      root.unmount();
    });
  });

  test('restores an area filter and links the latest reported update to the response and decision', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const country = { id: 1, slug: 'greece', name: 'Ελλάδα', type: 'country' };
    const town = { id: 2, name: 'Athens', name_local: 'Αθήνα' };
    const progress = { stage: 'response', note: 'Ανακοινώθηκε απόφαση', response: 'Θετική απάντηση', decisionPollId: 10,
      history: [{ at: '2026-11-18T09:00:00Z' }] };
    const props = { activeTab: 'suggestions', location: country, scope: '2', onScopeChange: jest.fn(),
      suggestions: [{ id: 4, title: 'National', location: country }, { id: 5, title: 'Local', location: town, progress }],
      entities: { users: [], usersCount: 0, unclaimed: [], unclaimedCount: 0 }, TAB_LABELS: {}, visibleTabs: ['suggestions'] };
    await act(async () => root.render(React.createElement(LocationTabs, props)));
    const panel = container.querySelector('#tabpanel-suggestions');
    expect(panel.textContent).toContain('Ανακοινώθηκε απόφαση');
    expect(panel.textContent).not.toContain('National');
    expect(panel.querySelector('time').dateTime).toBe(progress.history[0].at);
    expect(panel.querySelector('a[href="/suggestions/5#proposal-progress"]')).toBeTruthy();
    expect(panel.querySelector('a[href="/polls/10"]')).toBeTruthy();
    expect(container.querySelector('option[value="1"]').textContent).toBe('Πανελλαδικά');
    await act(async () => root.unmount());
  });

  test('renders polls in compact grid layout and explicit empty CTA copy', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(LocationTabs, {
        activeTab: 'polls',
        onTabChange: () => {},
        activePolls: [
          {
            id: 21,
            title: 'Τοπική ψηφοφορία 1',
            description: 'Περιγραφή',
            status: 'open',
            createdAt: '2026-05-18T00:00:00.000Z',
          },
          {
            id: 22,
            title: 'Τοπική ψηφοφορία 2',
            description: 'Περιγραφή',
            status: 'open',
            createdAt: '2026-05-19T00:00:00.000Z',
          },
        ],
        newsArticles: [],
        regularArticles: [],
        entities: { usersCount: 0, users: [], unclaimedCount: 0, unclaimed: [] },
        suggestions: [],
        isAuthenticated: false,
        locationIdentifier: 'attica',
        TAB_LABELS: {
          polls: 'Polls',
          news: 'News',
          articles: 'Articles',
          users: 'Users',
          unclaimed: 'Unclaimed',
          suggestions: 'Suggestions',
          elections: 'Elections',
        },
        visibleTabs: ['polls'],
        loading: false,
      }));
    });

    expect(container.querySelector('.grid.gap-4.sm\\:grid-cols-2')).toBeTruthy();

    await act(async () => {
      root.render(React.createElement(LocationTabs, {
        activeTab: 'polls',
        onTabChange: () => {},
        activePolls: [],
        newsArticles: [],
        regularArticles: [],
        entities: { usersCount: 0, users: [], unclaimedCount: 0, unclaimed: [] },
        suggestions: [],
        isAuthenticated: false,
        locationIdentifier: 'attica',
        TAB_LABELS: {
          polls: 'Polls',
          news: 'News',
          articles: 'Articles',
          users: 'Users',
          unclaimed: 'Unclaimed',
          suggestions: 'Suggestions',
          elections: 'Elections',
        },
        visibleTabs: ['polls'],
        loading: false,
      }));
    });

    expect(container.textContent).toContain('+ Ξεκίνησε ψηφοφορία');

    await act(async () => {
      root.unmount();
    });
  });
});

test('single-level navigation preserves direct tab links and proposal location context', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onTabChange = jest.fn();
  const props = {
    activeTab: 'news', onTabChange, activePolls: [], newsArticles: [], regularArticles: [],
    entities: { usersCount: 0, users: [], unclaimedCount: 0, unclaimed: [] }, suggestions: [],
    locationIdentifier: 'athens', locationId: 101, visibleTabs: ['polls', 'suggestions', 'news', 'articles', 'users'],
    TAB_LABELS: { polls: 'Ψηφοφορίες', suggestions: 'Προτάσεις', news: 'Ειδήσεις', articles: 'Άρθρα', users: 'Μέλη' },
  };
  await act(async () => root.render(React.createElement(LocationTabs, props)));
  expect([...container.querySelectorAll('[role="tab"]')].map(el => el.textContent)).toEqual(['Ψηφοφορίες', 'Προτάσεις', 'Ειδήσεις', 'Άρθρα', 'Μέλη']);
  expect(container.querySelector('[role=group]')).toBeNull();
  await act(async () => container.querySelector('#tab-suggestions').click());
  expect(onTabChange).toHaveBeenCalledWith('suggestions');
  await act(async () => root.render(React.createElement(LocationTabs, { ...props, activeTab: 'suggestions' })));
  expect(container.querySelector('#tabpanel-suggestions a').getAttribute('href')).toBe('/suggestions/new?locationId=101');
  expect(container.querySelector('#tab-suggestions').getAttribute('tabindex')).toBe('0');
  await act(async () => root.unmount());
  container.remove();
});

 test('recent activity is the default and switches without a second visible preview', async () => {
  const { DEFAULT_TAB, ALWAYS_VISIBLE_TABS } = require('../lib/constants/locations');
  expect(DEFAULT_TAB).toBe('recent');
  expect(ALWAYS_VISIBLE_TABS).toContain('recent');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onTabChange = jest.fn();
  const props = {
    activeTab: DEFAULT_TAB, onTabChange, activePolls: [], newsArticles: [], regularArticles: [],
    entities: { usersCount: 0, users: [], unclaimedCount: 0, unclaimed: [] },
    suggestions: [{ id: 1, title: 'Local proposal', body: 'Details' }],
    visibleTabs: ['recent', 'suggestions'], TAB_LABELS: { recent: 'Πρόσφατα', suggestions: 'Προτάσεις' },
  };
  await act(async () => root.render(React.createElement(LocationTabs, props)));
  expect(container.querySelectorAll('[role=tabpanel]:not([hidden])')).toHaveLength(1);
  expect(container.querySelector('#tabpanel-recent').textContent).toContain('Local proposal');
  await act(async () => container.querySelector('#tab-recent').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  expect(onTabChange).toHaveBeenCalledWith('suggestions');
  expect(document.activeElement.id).toBe('tab-suggestions');
  await act(async () => root.render(React.createElement(LocationTabs, { ...props, activeTab: 'suggestions' })));
  expect(container.querySelector('#tabpanel-recent')).toBeNull();
  expect(container.querySelectorAll('[role=tabpanel]:not([hidden])')).toHaveLength(1);
  await act(async () => root.unmount());
  container.remove();
});

test('participation switches between separate issue and proposal panels', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const props = {
    visibleTabs: ['issues', 'proposals'], TAB_LABELS: { issues: 'Issues (3)', proposals: 'Proposals (1)' },
    location: { id: 1 }, entities: {}, onTabChange: jest.fn(), activityPanel: tab => tab,
  };
  const render = activeTab => act(async () => root.render(React.createElement(LocationTabs, { ...props, activeTab })));
  try {
    await render('issues');
    expect(container.querySelector('[role="tabpanel"]:not([hidden])').textContent).toBe('issues');
    await act(async () => container.querySelector('#tab-proposals').click());
    expect(props.onTabChange).toHaveBeenCalledWith('proposals');
    await render('proposals');
    expect(container.querySelector('[role="tabpanel"]:not([hidden])').textContent).toBe('proposals');
    expect(container.querySelector('[aria-selected="true"]').textContent).toBe('Proposals (1)');
  } finally {
    await act(async () => root.unmount());
  }
});

test('location poll covers fall back in order and update at the deadline', async () => {
  jest.useFakeTimers();
  const container = document.createElement('div');
  const root = createRoot(container);
  const props = {
    activeTab: 'polls', visibleTabs: ['polls'], TAB_LABELS: { polls: 'Polls' },
    location: { id: 1, imageUrl: '/town.jpg' }, entities: {}, onTabChange: jest.fn(),
    activePolls: [
      { id: 1, title: 'Health', category: 'Υγεία & Wellness', bannerImageUrl: '/cover.jpg', totalVotes: 1,
        status: 'active', deadline: new Date(Date.now() + 120000).toISOString() },
      { id: 2, title: 'Other', category: 'Άλλο', totalVotes: 0, status: 'active' },
    ],
  };
  try {
    await act(async () => root.render(React.createElement(LocationTabs, props)));
    const [health, other] = container.querySelectorAll('article');
    expect(health.querySelector('img').getAttribute('src')).toBe('/cover.jpg');
    expect(health.textContent).toContain('1 ψήφος');
    expect(health.textContent).toContain('Λήγει σε 2 λεπτά');
    expect(other.querySelector('img').getAttribute('src')).toBe('/town.jpg');
    expect(other.textContent).toContain('0 ψήφοι');
    expect(other.textContent).toContain('Χωρίς προθεσμία');
    await act(async () => health.querySelector('img').dispatchEvent(new Event('error')));
    expect(health.querySelector('img')).toBeNull();
    expect(health.querySelector('svg')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(60000));
    expect(health.textContent).toContain('Λήγει σε 1 λεπτό');
    await act(async () => jest.advanceTimersByTime(60000));
    const panel = container.querySelector('#tabpanel-polls');
    expect(panel.textContent).not.toContain('Health');
    expect(panel.textContent).toContain('Ενεργές (1)');
    const completed = panel.querySelector('button[aria-pressed="false"]');
    expect(completed.textContent).toBe('Ολοκληρωμένες (1)');
    await act(async () => completed.click());
    expect(panel.textContent).toContain('Health');
    expect(panel.textContent).not.toContain('Other');
    expect(panel.textContent).toContain('Έληξε');
    expect(panel.textContent).toContain('Ολοκληρωμένη');
  } finally {
    await act(async () => root.unmount());
    jest.useRealTimers();
  }
});
