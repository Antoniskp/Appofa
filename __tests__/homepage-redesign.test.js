/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let mockUser = null;
const mockGet = jest.fn();
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, prefetch, scroll, ...props }) => require('react').createElement('a', { href, ...props }, children) }));
jest.mock('next/dynamic', () => loader => {
  const isMap = loader.toString().includes('PoliticalMapWidget');
  return isMap
    ? props => require('react').createElement('div', { 'data-testid': 'territory-map', 'data-home-location': props.homeLocationId })
    : require('../components/articles/VideoThumbnailCard').default;
});
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/lib/api', () => ({
  homepageAPI: { get: (...args) => mockGet(...args) },
  suggestionAPI: { getProgress: jest.fn().mockResolvedValue({ success: true, data: [] }) },
}));
jest.mock('@/components/geo/CountryEntryPopup', () => () => null);
jest.mock('@/components/OnboardingCard', () => () => null);
jest.mock('@/components/HomeHero', () => props => require('react').createElement('div', { 'data-testid': 'original-hero' }, props.featuredPoll?.title));
jest.mock('@/components/HomeActionLanes', () => () => require('react').createElement('div', { 'data-testid': 'action-lanes' }));
jest.mock('@/components/GovernmentSnapshotSection', () => () => require('react').createElement('div', { 'data-testid': 'government' }));
jest.mock('@/components/SuggestionCard', () => ({ suggestion }) => require('react').createElement('p', null, suggestion.title));
jest.mock('@/components/polls/PollCard', () => ({ poll }) => require('react').createElement('p', null, poll.title));
jest.mock('@/components/articles/ArticleCard', () => ({ article }) => require('react').createElement('p', null, article.title));
const mockPositions = jest.fn();
const mockVote = jest.fn();
jest.mock('@/lib/api/positions', () => ({ positionAPI: { list: (...args) => mockPositions(...args), vote: (...args) => mockVote(...args) } }));
const Home = require('../components/home/HomePageClient').default;
const payload = { suggestions: [{ id: 1, title: 'Public sample proposal' }], polls: [], latestNews: [{ id: 2, title: 'Local news', type: 'news' }], latestArticles: [{ id: 3, title: 'Community article', type: 'articles' }], videos: [{ id: 4, title: 'Community video' }], prefectures: [{ id: 12, name: 'Attica' }], manifestData: [{ slug: 'public-commitment', title: 'Public commitment', randomSupporters: [] }] };
describe('Political map homepage', () => {
  test('lets visitors read a real position before asking them to register', async () => {
    mockPositions.mockResolvedValue({ data: { positions: [{ id: 9, title: 'Safer crossings', body: 'Add a crossing near the school.', support: 2, oppose: 1, unsure: 0 }] } });
    await render();
    const card = container.querySelector('#policy-vote');
    expect(card.textContent).toContain('Safer crossings');
    expect(card.textContent).toContain('άτομα έχουν απαντήσει');
    expect(card.querySelector('a[href^="/register?next="]').href).toContain(encodeURIComponent('/#policy-vote'));
    expect(card.querySelector('a[href="/profile#party-alignment"]')).toBeNull();
    expect(card.querySelector('button')).toBeNull();
    expect(mockVote).not.toHaveBeenCalled();
  });
  let container, root;
  beforeEach(() => {
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockUser = null;
    mockGet.mockReset().mockResolvedValue({ success: true, data: payload });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
  const render = async () => { await act(async () => root.render(React.createElement(Home))); };
  test('puts the political widget after the hero and before participation, news and polls', async () => {
    await render();
    for (const id of ['original-hero', 'territory-map', 'action-lanes']) expect(container.querySelector('[data-testid="' + id + '"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="government"]')).toBeNull();
    expect(container.textContent).not.toContain('Τι έγινε μετά τη συμμετοχή;');
    const sections = container.querySelectorAll('section');
    const widget = container.querySelector('[data-testid="territory-map"]');
    expect(sections[0].contains(widget)).toBe(true);
    expect(sections[0].querySelector('a[href="/map?layer=political"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="original-hero"]').compareDocumentPosition(widget) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mockPositions).toHaveBeenCalledWith(expect.objectContaining({ voteView: 'all', pool: 'home' }));
    expect(sections[1].querySelector('#policy-vote')).toBeTruthy();
    expect(sections[2].textContent).toContain('Local news');
    expect(sections[3].textContent).toContain('Δημοφιλείς ψηφοφορίες');
    expect(sections[3].compareDocumentPosition(container.querySelector('[data-testid="action-lanes"]')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const text of ['Local news', 'Community article', 'Community video', 'Public commitment']) expect(container.textContent).toContain(text);
    expect(container.querySelector('#home-area')).toBeNull();
  });
  test('shows varied activity for the saved area and removes it on logout', async () => {
    mockUser = { id: 1, homeLocation: { id: 42, slug: 'athens', name: 'Athens', name_local: 'Αθήνα' } };
    mockGet.mockImplementation(async locationId => ({ success: true, data: locationId === 42 ? {
      latestNews: [{ id: 8, title: 'Road closure', newsApprovedAt: '2026-11-24T10:00:00Z' }],
      suggestions: [
        { id: 1, title: 'Broken streetlight', type: 'problem', createdAt: '2026-11-28T10:00:00Z' },
        { id: 2, title: 'Better signs', type: 'idea', createdAt: '2026-11-27T10:00:00Z' },
        { id: 3, title: 'More benches', type: 'idea', createdAt: '2026-11-26T10:00:00Z' },
      ],
      polls: [{ id: 7, title: 'Playground poll', createdAt: '2026-11-23T10:00:00Z' }],
    } : payload }));
    await render();
    expect(mockGet).toHaveBeenCalledWith(42, ['latestNews', 'latestArticles', 'suggestions', 'polls']);
    expect(container.querySelector('[data-testid="territory-map"]').getAttribute('data-home-location')).toBe('42');
    const activity = container.querySelectorAll('section')[2];
    expect(activity.getAttribute('aria-label')).toBe('Στην περιοχή σου · Αθήνα');
    expect(activity.querySelector('a[href="/locations/athens"]').textContent).toContain('Δες τη σελίδα της περιοχής');
    expect([...activity.querySelectorAll('h3')].map(heading => heading.textContent)).toEqual(['Broken streetlight', 'Road closure', 'Playground poll']);
    expect(activity.querySelector('a[href="/suggestions/1"]').textContent).toContain('Πρόβλημα');
    expect(activity.querySelector('a[href="/news/8-road-closure"] time').dateTime).toBe('2026-11-24T10:00:00.000Z');
    expect(activity.querySelector('a[href="/polls/7-playground-poll"]').textContent).toContain('Δες την ψηφοφορία');
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockUser = null;
    await render();
    expect(container.querySelector('section[aria-label^="Στην περιοχή σου"]')).toBeNull();
  });

  test('shows three recent video cards with full-frame previews and a dated category', async () => {
    mockGet.mockResolvedValue({ success: true, data: {
      ...payload,
      tags: { article: ['unrelated tag'] },
      videos: [1, 2, 3, 4].map(id => ({
        id, title: `Video ${id}`, sourceProvider: 'tiktok', category: 'Οικονομία',
        sourceMeta: { thumbnailUrl: '/images/test-video.png', authorName: 'Video creator' },
        createdAt: '2026-11-29T08:00:00Z',
      })),
    } });
    await render();
    const videos = container.querySelector('section[aria-label="Τελευταία Βίντεο"]');
    expect(videos.querySelector('a[href="/videos"]').textContent).toBe('Όλα τα βίντεο');
    expect([...videos.querySelectorAll('h3')].map(heading => heading.textContent)).toEqual(['Video 1', 'Video 2', 'Video 3']);
    const first = videos.querySelector('a[href="/videos/1-video-1"]');
    expect(first.querySelector('img').classList.contains('object-contain')).toBe(true);
    expect(first.querySelector('time').dateTime).toBe('2026-11-29T08:00:00.000Z');
    expect(first.textContent).toContain('Οικονομία');
    expect(first.textContent).toContain('Video creator');
    expect(videos.textContent).not.toContain('unrelated tag');
  });

  test('leads with the analysis and puts poll questions ahead of topics', async () => {
    mockGet.mockResolvedValue({ success: true, data: {
      ...payload,
      latestAnalysis: [{ id: 6, title: 'Lead analysis', type: 'analysis' }],
      latestGreekNews: [{ id: 8, title: 'Greek headline', type: 'news' }],
      latestWorldNews: [{ id: 9, title: 'World headline', type: 'news' }],
      polls: [{ id: 7, title: 'Street safety poll' }],
    } });
    await render();
    const editorial = container.querySelector('section[aria-label="Ειδήσεις, απόψεις και αναλύσεις"]');
    expect([...editorial.querySelectorAll('h3, h4')].map(heading => heading.textContent)).toEqual(['Lead analysis', 'Ελλάδα', 'Greek headline', 'Κόσμος', 'World headline']);
    expect(editorial.querySelector('a[href="/analyses"]').textContent).toBe('Όλες οι αναλύσεις');
    expect(editorial.querySelector('a[href="/news"]').textContent).toBe('Όλες οι ειδήσεις');
    const categoryLinks = [...editorial.querySelectorAll('h3 a')];
    expect(categoryLinks.map(link => new URL(link.href).searchParams.get('category'))).toEqual(['Ελλάδα', 'Κόσμος']);
    expect(container.textContent.match(/Lead analysis/g)).toHaveLength(1);

    const polls = container.querySelector('section[aria-label="Δημοφιλείς ψηφοφορίες"]');
    expect(polls.querySelector('nav').previousElementSibling.textContent).toBe('Street safety poll');
  });

  test('reveals attribution after a saved vote and fetches another unanswered position', async () => {
    mockUser = { id: 17 };
    mockPositions.mockResolvedValueOnce({ data: { positions: [{ id: 9, title: 'Sample policy', body: 'Policy text', position: { organization: { name: 'Sample party' } } }] } });
    await render();
    const card = container.querySelector('#policy-vote');
    expect(card.textContent).toContain('Sample policy');
    expect(card.textContent).not.toContain('Sample party');
    await act(async () => card.querySelector('button').click());
    expect(mockVote).toHaveBeenCalledWith(9, 1);
    expect(card.textContent).toContain('Sample party');
    await act(async () => card.querySelector('button').click());
    expect(mockPositions).toHaveBeenLastCalledWith(expect.objectContaining({ voteView: 'unanswered', pool: 'home' }));
    expect(card.textContent).toContain('Δεν υπάρχουν άλλες θέσεις');
    expect(card.querySelector('a[href="/profile#party-alignment"]').textContent).toBe(require('../messages/el.json').signupJourney.policy_results_link);
  });
  test('preserves featured-poll audience settings', async () => {
    mockGet.mockResolvedValue({ success: true, data: { ...payload, featuredPoll: { title: 'Members poll' }, homepageSettings: { featuredPoll: { enabled: true, audience: 'registered' } } } });
    await render();
    expect(container.querySelector('#policy-vote').closest('section').textContent).not.toContain('Members poll');
    mockUser = { id: 1, username: 'member' };
    await render();
    expect(container.querySelector('#policy-vote').closest('section').textContent).toContain('Members poll');
  });
  test('shows a loading failure instead of silently rendering an empty response', async () => {
    mockGet.mockResolvedValue({ success: false, message: 'Homepage unavailable' });
    await render();
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    expect(container.textContent).toContain('Σφάλμα φόρτωσης');
  });

  test('retries only a failed section and retains successful content', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: payload, errors: { polls: 'unavailable' } });
    await render();
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(container.textContent).toContain('Local news');
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [{ id: 9, title: 'Recovered poll' }] }, errors: {} });
    await act(async () => container.querySelector('[role="alert"] button').click());
    expect(mockGet).toHaveBeenLastCalledWith(undefined, ['polls']);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Recovered poll');
    expect(container.textContent).toContain('Local news');
  });

  test('keeps other errors after recovering from a network failure', async () => {
    mockGet.mockRejectedValueOnce(new Error('offline'));
    await render();
    expect(container.querySelector('[data-testid="territory-map"]')).toBeTruthy();
    const failedSections = Array.from(container.querySelectorAll('[role="alert"]')).map(alert => alert.closest('section'));
    const pollsSection = failedSections.find(section => section.getAttribute('aria-label') === require('../messages/el.json').home.top_polls_title);
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [] }, errors: {} });
    await act(async () => pollsSection.querySelector('[role="alert"] button').click());
    expect(pollsSection.querySelector('[role="alert"]')).toBeNull();
    for (const section of failedSections.filter(section => section !== pollsSection)) expect(section.querySelector('[role="alert"]')).toBeTruthy();
  });

  test('discards a previous account response and clears private content on logout', async () => {
    let resolveOld;
    mockUser = { id: 7 };
    mockGet.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    await render();
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockUser = null;
    await render();
    await act(async () => resolveOld({ success: true, data: { suggestions: [{ id: 1, title: 'Private proposal' }] } }));
    expect(container.textContent).not.toContain('Private proposal');
    expect(container.textContent).toContain('Public sample proposal');
  });

  test('loads successfully in React Strict Mode', async () => {
    await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Home))));
    expect(container.textContent).toContain('Local news');
  });

  test('overlapping section retries retain both recovered results', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: payload, errors: { polls: 'unavailable', suggestions: 'unavailable' } });
    await render();
    let resolveFirst;
    mockGet.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }));
    await act(async () => container.querySelector('[role="alert"] button').click());
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [{ id: 1, title: 'Latest poll' }], suggestions: [{ id: 2, title: 'Recovered suggestion' }] } });
    await act(async () => container.querySelector('[role="alert"] button').click());
    expect(mockGet).toHaveBeenLastCalledWith(undefined, ['polls', 'suggestions']);
    await act(async () => resolveFirst({ success: true, data: { polls: [{ id: 3, title: 'Stale poll' }] } }));
    expect(container.textContent).toContain('Latest poll');
    expect(container.textContent).toContain('Recovered suggestion');
    expect(container.textContent).not.toContain('Stale poll');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});
