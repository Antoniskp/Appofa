/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = require('react');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const immediateTimers = [];
const originalFetch = global.fetch;

beforeAll(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn(() => Promise.resolve({
    ok: true,
    json: async () => ({ type: 'FeatureCollection', features: [] }),
  }));
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  global.setTimeout = (callback, delay) => {
    if (typeof callback === 'function') {
      immediateTimers.push(() => callback(delay));
    }
    return immediateTimers.length;
  };
  global.clearTimeout = () => {};
});

afterAll(() => {
  immediateTimers.splice(0, immediateTimers.length);
  jest.useRealTimers();
  global.fetch = originalFetch;
  delete global.ResizeObserver;
});
const { createRoot } = require('react-dom/client');
const { ToastProvider } = require('../components/ToastProvider');

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, onClick, onNavigate, prefetch, scroll, ...props }) => React.createElement('a', {
      href, ...props,
      onClick: event => {
        onClick?.(event);
        if (onNavigate && !event.defaultPrevented) {
          event.preventDefault();
          onNavigate();
        }
      },
    }, children)
  };
});

jest.mock('next/image', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ src, alt, ...props }) => React.createElement('img', { src, alt, ...props })
  };
});

const mockRouter = { push: jest.fn() };
const mockSearchParams = new URLSearchParams();
jest.spyOn(mockSearchParams, 'get');

jest.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => mockRouter,
  usePathname: () => '/',
  useSearchParams: () => mockSearchParams
}));

jest.mock('@/lib/auth-context', () => ({
  useAuth: jest.fn()
}));

jest.mock('@/lib/api', () => ({
  authAPI: {
    getOAuthConfig: jest.fn(() => Promise.resolve({
      success: true,
      data: { github: false, google: false, facebook: false }
    })),
    getProfile: jest.fn(() => Promise.resolve({
      success: true,
      data: { user: null }
    })),
    checkUsernameAvailability: jest.fn(() => Promise.resolve({
      available: true
    }))
  },
  articleAPI: {
    getAll: jest.fn(() => Promise.resolve({
      success: true,
      data: { articles: [], pagination: { totalPages: 1 } }
    })),
    getCategoryCounts: jest.fn(() => Promise.resolve({
      success: true,
      data: { counts: {} }
    }))
  },
  statsAPI: {
    getCommunityStats: jest.fn(() => Promise.resolve({
      success: true,
      data: {
        totalLocations: 10,
        activeUsers: 5,
        areasNeedingModerators: 7,
        totalArticles: 20,
        totalPolls: 8,
        totalUsers: 42,
        totalVotes: 130,
        totalComments: 55,
        updatedAt: '2024-01-01T12:00:00.000Z'
      }
    }))
  },
  adminAPI: {
    getHealthStatus: jest.fn(() => Promise.resolve({
      success: true,
      status: 'healthy',
      timestamp: '2024-01-01T12:00:00.000Z',
      responseTimeMs: 12,
      uptime: 120,
      infrastructureChecks: {
        api: {
          status: 'healthy',
          responseTimeMs: 0,
          message: 'API responding'
        },
        database: {
          status: 'healthy',
          responseTimeMs: 5,
          message: 'Database connection successful'
        }
      },
      functionalChecks: {
        articleRead: {
          status: 'healthy',
          responseTimeMs: 8,
          message: 'Article retrieval working',
          count: 10
        },
        authValidation: {
          status: 'healthy',
          responseTimeMs: 3,
          message: 'User authentication ready',
          activeUsers: 5
        },
        pollRead: {
          status: 'healthy',
          responseTimeMs: 6,
          message: 'Poll retrieval working',
          count: 5,
          activePolls: 3
        },
        pollVoting: {
          status: 'healthy',
          responseTimeMs: 4,
          message: 'Poll voting functionality ready',
          totalVotes: 15
        }
      }
    })),
    getWorkerHealthStatus: jest.fn(() => Promise.resolve({
      success: true,
      data: { status: 200, latencyMs: 12, data: { ok: true } }
    })),
    sendWorkerTestSnapshot: jest.fn(() => Promise.resolve({
      success: true,
      data: { status: 202, latencyMs: 20, data: { accepted: true } }
    })),
    listWorkerTokens: jest.fn(() => Promise.resolve({
      success: true,
      data: []
    })),
    createWorkerToken: jest.fn(() => Promise.resolve({
      success: true,
      data: { id: 1, name: 'Worker token', token: 'appofa_wt_example' }
    })),
    revokeWorkerToken: jest.fn(() => Promise.resolve({
      success: true,
      data: { id: 1, revoked_at: '2026-05-14T14:00:00.000Z' }
    }))
  },
  adminSummaryAPI: {
    getQueueCounts: jest.fn(() => Promise.resolve({}))
  },
  pollAPI: {
    getAll: jest.fn(() => Promise.resolve({ success: true, data: [] })),
    getCategoryCounts: jest.fn(() => Promise.resolve({ success: true, data: { counts: {} } })),
  },
  suggestionAPI: {
    getProgress: jest.fn(() => Promise.resolve({ success: true, data: [], pagination: { currentPage: 1, totalPages: 0 } })),
    getAll: jest.fn(() => Promise.resolve({ success: true, data: { suggestions: [] } })),
  },
  manifestAPI: {
    getAll: jest.fn(() => Promise.resolve({ success: true, data: { manifests: [] } })),
    getRandomSupporters: jest.fn(() => Promise.resolve({ success: true, data: { users: [] } })),
  },
  locationAPI: {
    getAll: jest.fn(() => Promise.resolve({ success: true, locations: [] })),
  },
  homepageSettingsAPI: {
    get: jest.fn(() => Promise.resolve({ success: true, data: null })),
  },
  homepageAPI: {
    get: jest.fn(() => Promise.resolve({
      success: true,
      data: {
        latestArticles: [],
        latestNews: [],
        videos: [],
        polls: [],
        suggestions: [],
        prefectures: [],
        tags: { article: [], suggestion: [], poll: [] },
        homepageSettings: null,
        featuredPoll: null,
        manifestData: [],
      },
    })),
  },
  geoAPI: {
    detect: jest.fn(() => Promise.resolve({ success: true, data: { countryCode: null, countryName: null } })),
  }
}));

jest.mock('next/headers', () => ({
  cookies: jest.fn(() => ({
    get: jest.fn(() => null)
  }))
}));

jest.mock('next-intl/server', () => ({ getTranslations: jest.fn() }));

const { useAuth } = require('@/lib/auth-context');
const { articleAPI, geoAPI, homepageAPI, locationAPI, pollAPI } = require('@/lib/api');
const { newsCategories } = require('@/lib/utils/newsCategories');

const buildAuthState = (overrides = {}) => ({
  user: null,
  loading: false,
  login: jest.fn(),
  register: jest.fn(),
  logout: jest.fn(),
  updateProfile: jest.fn(),
  ...overrides
});

const flushPromises = async () => {
  await Promise.resolve();
  while (immediateTimers.length) {
    const pending = immediateTimers.splice(0, immediateTimers.length);
    pending.forEach((callback) => callback());
  }
};

const setInputValue = (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const setCheckboxValue = (input, checked) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'checked').set;
  setter.call(input, checked);
  input.dispatchEvent(new Event('click', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

const renderPage = async (Component) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(ToastProvider, null, React.createElement(Component)));
  });
  await act(async () => {
    await flushPromises();
  });

  return { container, root };
};

describe('Frontend smoke tests', () => {
  afterEach(() => {
    useAuth.mockReset();
    pollAPI.getAll.mockReset();
    pollAPI.getAll.mockResolvedValue({ success: true, data: [] });
    homepageAPI.get.mockReset();
    homepageAPI.get.mockResolvedValue({
      success: true,
      data: {
        latestArticles: [],
        latestNews: [],
        videos: [],
        polls: [],
        suggestions: [],
        prefectures: [],
        tags: { article: [], suggestion: [], poll: [] },
        homepageSettings: null,
        featuredPoll: null,
        manifestData: [],
      },
    });
    geoAPI.detect.mockReset();
    geoAPI.detect.mockResolvedValue({ success: true, data: { countryCode: null, countryName: null } });
    locationAPI.getAll.mockReset();
    locationAPI.getAll.mockResolvedValue({ success: true, locations: [] });
    mockSearchParams.delete('tag');
    mockSearchParams.delete('search');
    mockSearchParams.get.mockReset().mockImplementation(URLSearchParams.prototype.get.bind(mockSearchParams));
    mockRouter.push.mockReset();
    localStorage.clear();
    document.body.innerHTML = '';
  });

  test('renders the participation journey and proposal entry points', async () => {
    useAuth.mockReturnValue(buildAuthState());
    const HomePage = require('../components/home/HomePageClient').default;
    const { container, root } = await renderPage(HomePage);

    expect(container.textContent).toContain('Δες τι συμβαίνει στην περιοχή σου. Ψήφισε και πρότεινε λύσεις.');
    expect(container.textContent).toContain('Διάλεξε πώς θέλεις να συμμετέχεις');
    expect(container.querySelector('a[href="/locations"]')).toBeTruthy();
    expect(container.querySelector('a[href="/suggestions/new"]')).toBeTruthy();

    await act(async () => {
      root.unmount();
    });
  });

  test('labels guest voting on eligible cards and keeps members-only polls visible', async () => {
    useAuth.mockReturnValue(buildAuthState({ user: null }));
    const ballot = {
      type: 'binary',
      status: 'active',
      resultsVisibility: 'after_vote',
      options: [{ id: 1, text: 'Ναι' }, { id: 2, text: 'Όχι' }],
    };
    homepageAPI.get.mockResolvedValueOnce({
      success: true,
      data: { polls: [
        { ...ballot, id: 101, title: 'Guest poll', voteRestriction: 'anyone' },
        { ...ballot, id: 102, title: 'Members poll', voteRestriction: 'authenticated' },
      ] },
    });

    const HomePage = require('../components/home/HomePageClient').default;
    const { container, root } = await renderPage(HomePage);

    const polls = container.querySelector('section[aria-label="Δημοφιλείς ψηφοφορίες"]');
    const [guestPoll, membersPoll] = polls.querySelectorAll('article');
    expect(guestPoll.textContent).toContain('Guest poll');
    expect(guestPoll.textContent).toContain('Χωρίς εγγραφή');
    expect(guestPoll.querySelector('button').textContent).toBe('Ναι');
    expect(membersPoll.textContent).toContain('Members poll');
    expect(membersPoll.textContent).not.toContain('Χωρίς εγγραφή');
    expect(membersPoll.querySelector('button')).toBeNull();
    expect(container.querySelector('a[href="/polls?voteRestriction=anyone"]')).toBeTruthy();
    expect(homepageAPI.get).toHaveBeenCalledWith(undefined, undefined);

    await act(async () => {
      root.unmount();
    });
  });

  test('shows country suggestion popup only for unauthenticated non-GR visitors', async () => {
    useAuth.mockReturnValue(buildAuthState({ user: null }));
    geoAPI.detect.mockResolvedValue({
      success: true,
      data: { countryCode: 'DE', countryName: 'Germany' },
    });
    locationAPI.getAll.mockResolvedValue({
      success: true,
      locations: [{ code: 'DE', name: 'Germany', name_local: 'Germany' }],
    });

    const HomePage = require('../components/home/HomePageClient').default;
    const { container, root } = await renderPage(HomePage);

    expect(container.textContent).toContain('Θέλεις την τοπική έκδοση;');
    expect(container.textContent).toContain('Μετάβαση σε {country}');

    await act(async () => {
      root.unmount();
    });
  });

  test('does not show country suggestion popup for authenticated users', async () => {
    useAuth.mockReturnValue(buildAuthState({
      user: { id: 99, username: 'member' },
    }));
    geoAPI.detect.mockResolvedValue({
      success: true,
      data: { countryCode: 'DE', countryName: 'Germany' },
    });

    const HomePage = require('../components/home/HomePageClient').default;
    const { container, root } = await renderPage(HomePage);

    expect(container.textContent).not.toContain('Θέλεις την τοπική έκδοση;');

    await act(async () => {
      root.unmount();
    });
  });

  test('persists country popup stay decision and does not re-open after decision exists', async () => {
    useAuth.mockReturnValue(buildAuthState({ user: null }));
    geoAPI.detect.mockResolvedValue({
      success: true,
      data: { countryCode: 'DE', countryName: 'Germany' },
    });
    locationAPI.getAll.mockResolvedValue({
      success: true,
      locations: [{ code: 'DE', name: 'Germany', name_local: 'Germany' }],
    });

    const HomePage = require('../components/home/HomePageClient').default;
    const { container, root } = await renderPage(HomePage);

    const stayButton = Array.from(container.querySelectorAll('button')).find((button) => (
      button.textContent.includes('Παραμονή στην αρχική')
    ));
    expect(stayButton).toBeTruthy();

    await act(async () => {
      stayButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flushPromises();
    });

    const storedDecision = JSON.parse(localStorage.getItem('appofa_country_entry_decision_v1'));
    expect(storedDecision.decision).toBe('stay');
    expect(container.textContent).not.toContain('Θέλεις την τοπική έκδοση;');

    await act(async () => {
      root.unmount();
    });

    geoAPI.detect.mockClear();

    const secondRender = await renderPage(HomePage);
    expect(secondRender.container.textContent).not.toContain('Θέλεις την τοπική έκδοση;');
    expect(geoAPI.detect).not.toHaveBeenCalled();

    await act(async () => {
      secondRender.root.unmount();
    });
  });

  test('renders the articles category menu and empty state', async () => {
    useAuth.mockReturnValue(buildAuthState());
    const ArticlesPage = require('../app/articles/page').default;
    const { container, root } = await renderPage(ArticlesPage);

    expect(container.textContent).toContain('Όλες οι κατηγορίες');
    expect(container.textContent).toContain('Δεν βρέθηκαν άρθρα');

    await act(async () => {
      root.unmount();
    });
  });

  test('shows analysis search and empty-state copy for the filtered Analyses page', async () => {
    useAuth.mockReturnValue(buildAuthState());
    mockSearchParams.get.mockImplementation((key) => ({ tag: 'housing policy', type: 'articles' })[key] ?? null);
    const AnalysesPage = require('../app/analyses/page').default;
    const { container, root } = await renderPage(AnalysesPage);

    expect(container.querySelector('h1').textContent).toBe('Αναλύσεις');
    const search = container.querySelector('input[type="search"]');
    expect(search.placeholder).toBe('Αναζήτηση κειμένου ή #ετικέτας');
    expect(search.value).toBe('#housing policy');
    expect(container.textContent).toContain('Δεν βρέθηκαν αναλύσεις');
    expect(articleAPI.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'analysis', tag: 'housing policy' }));

    await act(async () => root.unmount());
  });

  test.each(['', 'Κόσμος'])('requests fresh news and counts for category "%s"', async category => {
    const { getNewsFeed } = require('../app/news/(feed)/news-feed');
    global.fetch.mockClear();
    await getNewsFeed({ category, page: 1 });

    const requests = global.fetch.mock.calls;
    expect(requests.map(([url]) => url.pathname)).toEqual(['/api/articles', '/api/articles/category-counts']);
    expect(requests[0][0].searchParams.get('category')).toBe(category || null);
    for (const [, options] of requests) {
      expect(options.cache).toBe('no-store');
      expect(options.next?.revalidate).toBeUndefined();
    }
  });

  test('shows popular news categories as pills, offers the rest under More, and submits a tag search', async () => {
    useAuth.mockReturnValue(buildAuthState());
    const NewsPage = require('../app/news/(feed)/page').default;
    const NewsFeedLayout = require('../app/news/(feed)/layout').default;
    async function renderNews(query = {}) {
      global.fetch
        .mockResolvedValueOnce({ ok: true, json: async () => ({
          data: { articles: [], pagination: { totalPages: 1 } },
        }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({
          data: { counts: { Θάλασσα: 7, Τεχνολογία: 3, Κόσμος: 2, Ελλάδα: 1, Οικονομία: 1 } },
        }) });
      const listing = await NewsPage({ searchParams: Promise.resolve(query) });
      return () => React.createElement(NewsFeedLayout, null, listing);
    }
    const { container, root } = await renderPage(await renderNews());

    expect(container.textContent).toContain('Όλες οι κατηγορίες');
    expect(container.textContent).toContain('Δεν υπάρχουν ειδήσεις');

    const categoryGroup = container.querySelector('[aria-label="Όλες οι κατηγορίες"]');
    const pills = ['Όλες οι κατηγορίες', 'Θάλασσα', 'Τεχνολογία', 'Κόσμος', 'Ελλάδα'];
    expect(Array.from(categoryGroup.querySelectorAll(':scope > a'), link => link.textContent)).toEqual(pills);

    const trigger = categoryGroup.querySelector('button[aria-controls]');
    const categoryMenu = document.getElementById(trigger.getAttribute('aria-controls'));
    expect(trigger.textContent).toBe('Περισσότερες');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(categoryMenu.hidden).toBe(true);
    await act(async () => trigger.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(categoryMenu.hidden).toBe(false);
    expect(Array.from(categoryMenu.querySelectorAll('a'), link => link.textContent)).toEqual(
      newsCategories.map(category => category.label).filter(label => !pills.includes(label)),
    );

    const search = '#δημόσια υγεία';
    const form = container.querySelector('form[role="search"]');
    await act(async () => setInputValue(form.querySelector('input[type="search"]'), search));
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/news?${new URLSearchParams({ search })}`, { scroll: false });

    const SearchResults = await renderNews({ search });
    await act(async () => root.render(React.createElement(ToastProvider, null, React.createElement(SearchResults))));
    const [feedRequest] = global.fetch.mock.calls.find(([url]) => url.searchParams?.get('search') === search);
    expect(Object.fromEntries(feedRequest.searchParams)).toEqual(expect.objectContaining({
      type: 'news', status: 'published', search, page: '1',
    }));

    await act(async () => {
      root.unmount();
    });
  });

  test('keeps news category links available when a tap blurs the menu without moving focus', async () => {
    useAuth.mockReturnValue(buildAuthState());
    const NewsListing = require('../app/news/(feed)/NewsListing').default;
    const { container, root } = await renderPage(() => React.createElement(NewsListing, {
      query: { category: '', page: 1 },
      data: { articles: [], pagination: { totalPages: 1 } },
      locationPath: [],
    }));

    const trigger = container.querySelector('button[aria-controls]');
    const menu = document.getElementById(trigger.getAttribute('aria-controls'));
    const categoryLink = menu.querySelector('a[href^="/news/category/"]');

    await act(async () => trigger.click());
    await act(async () => trigger.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(menu.hidden).toBe(false);

    await act(async () => categoryLink.click());
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);

    await act(async () => trigger.click());
    await act(async () => categoryLink.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);

    await act(async () => trigger.click());
    const search = container.querySelector('input[type="search"]');
    await act(async () => search.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(menu.hidden).toBe(false);
    await act(async () => search.click());
    expect(menu.hidden).toBe(true);

    await act(async () => root.unmount());
  });

  test('renders login page form', async () => {
    mockSearchParams.get.mockReturnValue(null);
    useAuth.mockReturnValue(buildAuthState());
    const LoginPage = require('../app/login/page').default;
    const { container, root } = await renderPage(LoginPage);

    expect(container.textContent).toContain('Σύνδεση ή εγγραφή');
    expect(container.textContent).toContain('να δημιουργήσεις λογαριασμό');
    // Email-code sign-in comes first; the password form stays available below it.
    expect(container.querySelector('input[name="code"], input[name="email"]')).toBeTruthy();
    expect(container.querySelector('form[data-auth-form="password"] input[name="password"]')).toBeTruthy();

    await act(async () => {
      root.unmount();
    });
  });

  test('renders register page form', async () => {
    mockSearchParams.get.mockReturnValue(null);
    useAuth.mockReturnValue(buildAuthState());
    const RegisterPage = require('../app/register/page').default;
    const { container, root } = await renderPage(RegisterPage);

    expect(container.textContent).toContain('Δημιουργία λογαριασμού');
    expect(container.textContent).toContain('Δημιούργησε δωρεάν λογαριασμό');
    expect(container.textContent).not.toContain('Ή εγγραφή με email');
    expect(container.querySelector('[name="confirmPassword"]')).toBeNull();

    await act(async () => {
      root.unmount();
    });
  });

  test('register page defers personal details until after account creation', async () => {
    mockSearchParams.get.mockReturnValue(null);
    geoAPI.detect.mockResolvedValue({ success: true, data: { countryCode: 'GR', countryName: 'Greece' } });
    useAuth.mockReturnValue(buildAuthState());
    const RegisterPage = require('../app/register/page').default;
    const { container, root } = await renderPage(RegisterPage);
    for (const name of ['email', 'password']) {
      expect(container.querySelector('input[name="' + name + '"]')).toBeTruthy();
    }
    for (const name of ['username', 'confirmPassword', 'gdpr_marketing', 'firstNameNative', 'lastNameNative', 'nationality', 'homeLocationId', 'profileVisibility']) {
      expect(container.querySelector('[name="' + name + '"]')).toBeNull();
    }
    expect(container.textContent).not.toContain('Προσθήκη στοιχείων');
    await act(async () => root.unmount());
  });

  test('register page rejects a password below the minimum length', async () => {
    mockSearchParams.get.mockReturnValue(null);
    const registerMock = jest.fn(() => Promise.resolve({ success: true }));
    useAuth.mockReturnValue(buildAuthState({ register: registerMock }));
    const RegisterPage = require('../app/register/page').default;
    const { container, root } = await renderPage(RegisterPage);

    // The email-code form comes first and has its own email field, so target the password form.
    const passwordForm = container.querySelector('form[data-auth-form="password"]');
    const emailInput = passwordForm.querySelector('input[name="email"]');
    const passwordInput = passwordForm.querySelector('input[name="password"]');
    const gdprConsent = passwordForm.querySelector('input[name="gdpr_consent"]');

    await act(async () => {
      setInputValue(emailInput, 'shortpass@test.com');
      setInputValue(passwordInput, '12345');
      passwordInput.dispatchEvent(new Event('blur', { bubbles: true }));
      setCheckboxValue(gdprConsent, true);
      await flushPromises();
    });

    await act(async () => {
      const submitButton = Array.from(passwordForm.querySelectorAll('button')).find(
        (button) => button.textContent.includes('Δημιουργία λογαριασμού')
      );
      submitButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flushPromises();
    });

    expect(passwordForm.querySelector('[role="alert"]').textContent).toContain('τουλάχιστον');
    expect(document.activeElement).toBe(passwordInput);
    expect(registerMock).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  test.each([
    ['DE', null, '/onboarding'],
    ['GR', '/polls/42', '/polls/42'],
  ])('registers from %s without profile setup and preserves the destination', async (countryCode, next, destination) => {
    mockSearchParams.get.mockImplementation(key => key === 'next' ? next : null);
    mockRouter.push.mockClear();
    geoAPI.detect.mockResolvedValue({ success: true, data: { countryCode } });
    const registerMock = jest.fn().mockResolvedValue({ success: true });
    useAuth.mockReturnValue(buildAuthState({ register: registerMock }));
    const RegisterPage = require('../app/register/page').default;
    const { container, root } = await renderPage(RegisterPage);
    const passwordForm = container.querySelector('form[data-auth-form="password"]');
    await act(async () => {
      setInputValue(passwordForm.querySelector('input[name="email"]'), 'member@example.com');
      setInputValue(passwordForm.querySelector('input[name="password"]'), 'secret123');
      setCheckboxValue(passwordForm.querySelector('input[name="gdpr_consent"]'), true);
      await flushPromises();
    });
    await act(async () => {
      passwordForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await flushPromises();
    });
    expect(registerMock).toHaveBeenCalledTimes(1);
    expect(registerMock).toHaveBeenCalledWith({
      email: 'member@example.com', password: 'secret123',
      termsVersion: '2027-01', age16Confirmed: true,
      profileVisibility: 'registered', locale: 'el',
    });
    expect(mockRouter.push).toHaveBeenCalledWith(destination);
    expect(document.cookie).toContain('appofa_detected_country=' + countryCode);
    await act(async () => root.unmount());
  });

  test('renders admin status page for admin users', async () => {
    mockSearchParams.get.mockReturnValue(null);
    useAuth.mockReturnValue(buildAuthState({
      user: { role: 'admin', username: 'AdminUser', email: 'admin@test.com' }
    }));
    const HealthStatusPage = require('../app/admin/status/page').default;
    const { container, root } = await renderPage(HealthStatusPage);

    expect(container.textContent).toContain('System Health');
    expect(container.textContent).toContain('Overall Status');

    await act(async () => {
      root.unmount();
    });
  });

  test('renders admin worker status page for admin users', async () => {
    mockSearchParams.get.mockReturnValue(null);
    useAuth.mockReturnValue(buildAuthState({
      user: { role: 'admin', username: 'AdminUser', email: 'admin@test.com' }
    }));
    const WorkerStatusPage = require('../app/admin/worker-status/page').default;
    const { container, root } = await renderPage(WorkerStatusPage);

    expect(container.textContent).toContain('Worker Status');
    expect(container.textContent).toContain('Check health');
    expect(container.textContent).toContain('Send test snapshot');
    expect(container.textContent).toContain('Worker Tokens');
    expect(container.textContent).toContain('Create Token');

    await act(async () => {
      root.unmount();
    });
  });
});
