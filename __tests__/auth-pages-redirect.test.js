/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockRouter = { push: jest.fn() };
const mockSearchParams = { get: jest.fn(() => null) };

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams
}));

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children)
  };
});

jest.mock('@/lib/auth-context', () => ({
  useAuth: jest.fn()
}));

jest.mock('@/components/ToastProvider', () => {
  const React = require('react');
  return {
    useToast: () => ({
      success: jest.fn(),
      error: jest.fn()
    }),
    ToastProvider: ({ children }) => React.createElement(React.Fragment, null, children)
  };
});

jest.mock('@/hooks/useOAuthConfig', () => ({
  useOAuthConfig: () => ({
    config: { github: false, google: false, facebook: false }
  })
}));

jest.mock('@/components/ui/FormInput', () => {
  const React = require('react');
  return function FormInputMock(props) {
    return React.createElement('input', {
      name: props.name,
      type: props.type || 'text',
      value: props.value || '',
      onChange: props.onChange
    });
  };
});

jest.mock('@/components/ui/OAuthButtons', () => {
  const React = require('react');
  return function OAuthButtonsMock() {
    return React.createElement('div', null, 'oauth-buttons');
  };
});

jest.mock('@/components/ui/AuthDivider', () => {
  const React = require('react');
  return function AuthDividerMock() {
    return React.createElement('div', null, 'auth-divider');
  };
});

jest.mock('@/components/ui/Button', () => {
  const React = require('react');
  return function ButtonMock({ children, type = 'button' }) {
    return React.createElement('button', { type }, children);
  };
});

jest.mock('@/lib/api', () => ({
  authAPI: {
    getProfile: jest.fn(() => Promise.resolve({ success: true })),
    initiateGithubOAuth: jest.fn(() => Promise.resolve({ success: true })),
    initiateGoogleOAuth: jest.fn(() => Promise.resolve({ success: true })),
    checkUsernameAvailability: jest.fn(() => Promise.resolve({ success: true, available: true }))
  },
  geoAPI: {
    detect: jest.fn(() => Promise.resolve({ success: true, data: { countryCode: null, countryName: null } })),
  },
  locationAPI: {
    getById: jest.fn(() => Promise.resolve({ success: true, location: { hasModerator: true } })),
  }
}));

const { useAuth } = require('@/lib/auth-context');
const { authAPI, geoAPI, locationAPI } = require('@/lib/api');

const buildAuthState = (overrides = {}) => ({
  user: null,
  loading: false,
  login: jest.fn(),
  register: jest.fn(),
  ...overrides
});

const flushMicrotaskQueue = async () => {
  // Some page effects enqueue additional microtasks, so we flush twice.
  await Promise.resolve();
  await Promise.resolve();
};

const renderPage = async (Component) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(Component));
  });
  await act(async () => {
    await flushMicrotaskQueue();
  });

  return { container, root };
};

describe('Auth pages redirect behavior', () => {
  test('OAuth callback owns the redirect when auth state is already populated', async () => {
    mockSearchParams.get.mockImplementation(key => ({ oauth: '1', new: '1' }[key] || null));
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 } }));
    const LoginPage = require('../app/login/page').default;
    const { root } = await renderPage(LoginPage);
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/onboarding');
    await act(async () => root.unmount());
  });
  test('new OAuth accounts return to the saved page before considering onboarding', async () => {
    const saved = '/polls/10?tab=results#results';
    localStorage.setItem('returnTo', saved);
    mockSearchParams.get.mockImplementation(key => ({ oauth: '1', new: '1' }[key] || null));
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 } }));
    const LoginPage = require('../app/login/page').default;
    const { root } = await renderPage(LoginPage);
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith(saved);
    expect(localStorage.getItem('returnTo')).toBeNull();
    await act(async () => root.unmount());
  });
  test('password login and auth-state update redirect only once to the saved draft', async () => {
    localStorage.setItem('returnTo', '/locations/athens/improve');
    const login = jest.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue(buildAuthState({ login }));
    const LoginPage = require('../app/login/page').default;
    const { container, root } = await renderPage(LoginPage);
    await act(async () => {
      container.querySelector('form[data-auth-form="password"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await flushMicrotaskQueue();
    });
    useAuth.mockReturnValue(buildAuthState({ login, user: { id: 1 } }));
    await act(async () => root.render(React.createElement(LoginPage)));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/locations/athens/improve');
    await act(async () => root.unmount());
  });
  afterEach(() => {
    useAuth.mockReset();
    authAPI.checkUsernameAvailability.mockReset();
    authAPI.checkUsernameAvailability.mockResolvedValue({ success: true, available: true });
    geoAPI.detect.mockReset();
    geoAPI.detect.mockResolvedValue({ success: true, data: { countryCode: null, countryName: null } });
    locationAPI.getById.mockReset();
    locationAPI.getById.mockResolvedValue({ success: true, location: { hasModerator: true } });
    mockRouter.push.mockReset();
    mockSearchParams.get.mockReset();
    mockSearchParams.get.mockReturnValue(null);
    localStorage.clear();
    document.body.innerHTML = '';
  });

  test('login page renders form but does not redirect while auth is loading', async () => {
    useAuth.mockReturnValue(buildAuthState({ loading: true }));
    const LoginPage = require('../app/login/page').default;

    const { container, root } = await renderPage(LoginPage);

    expect(container.textContent).toContain('Σύνδεση ή εγγραφή');
    expect(container.textContent).toContain('να δημιουργήσεις λογαριασμό');
    expect(mockRouter.push).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  test('login page redirects once for authenticated users after auth loading completes', async () => {
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const LoginPage = require('../app/login/page').default;

    const { root } = await renderPage(LoginPage);

    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/');

    await act(async () => {
      root.unmount();
    });
  });

  test('login page honors safe next destinations and preserves them for account creation', async () => {
    mockSearchParams.get.mockImplementation((key) => (key === 'next' ? '/locations/athens?tab=polls#location-content' : null));
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const LoginPage = require('../app/login/page').default;

    const { container, root } = await renderPage(LoginPage);

    expect(mockRouter.push).toHaveBeenCalledWith('/locations/athens?tab=polls#location-content');
    const registerLink = [...container.querySelectorAll('a')].find((link) => (
      link.getAttribute('href')?.startsWith('/register?next=')
    ));
    expect(registerLink).toBeTruthy();
    expect(decodeURIComponent(registerLink.getAttribute('href'))).toBe('/register?next=/locations/athens?tab=polls#location-content');

    await act(async () => {
      root.unmount();
    });
  });

  test('login page rejects unsafe next destinations', async () => {
    mockSearchParams.get.mockImplementation((key) => (key === 'next' ? 'https://evil.example/phish' : null));
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const LoginPage = require('../app/login/page').default;

    const { root } = await renderPage(LoginPage);

    expect(mockRouter.push).toHaveBeenCalledWith('/');

    await act(async () => {
      root.unmount();
    });
  });

  test('login page avoids redirecting authenticated users back to auth pages', async () => {
    localStorage.setItem('returnTo', '/login');
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const LoginPage = require('../app/login/page').default;

    const { root } = await renderPage(LoginPage);

    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/');

    await act(async () => {
      root.unmount();
    });
  });

  test('register page renders form but does not redirect while auth is loading', async () => {
    useAuth.mockReturnValue(buildAuthState({ loading: true }));
    const RegisterPage = require('../app/register/page').default;

    const { container, root } = await renderPage(RegisterPage);

    expect(container.textContent).toContain('Δημιουργία λογαριασμού');
    expect(mockRouter.push).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  test('register page redirects once for authenticated users after auth loading completes', async () => {
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const RegisterPage = require('../app/register/page').default;

    const { root } = await renderPage(RegisterPage);

    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith('/');

    await act(async () => {
      root.unmount();
    });
  });

  test('register page honors safe next destinations and preserves them for login', async () => {
    mockSearchParams.get.mockImplementation((key) => (key === 'next' ? '/locations/athens' : null));
    useAuth.mockReturnValue(buildAuthState({ user: { id: 1 }, loading: false }));
    const RegisterPage = require('../app/register/page').default;

    const { container, root } = await renderPage(RegisterPage);

    expect(mockRouter.push).toHaveBeenCalledWith('/locations/athens');
    const loginLink = [...container.querySelectorAll('a')].find((link) => (
      link.getAttribute('href')?.startsWith('/login?next=')
    ));
    expect(loginLink).toBeTruthy();
    expect(decodeURIComponent(loginLink.getAttribute('href'))).toBe('/login?next=/locations/athens');

    await act(async () => {
      root.unmount();
    });
  });

  test('register page stores detected country cookie after geo detection', async () => {
    geoAPI.detect.mockResolvedValue({ success: true, data: { countryCode: 'DE', countryName: 'Germany' } });
    useAuth.mockReturnValue(buildAuthState({ user: null, loading: false }));
    const RegisterPage = require('../app/register/page').default;

    const { root } = await renderPage(RegisterPage);

    expect(document.cookie).toContain('appofa_detected_country=DE');

    await act(async () => {
      root.unmount();
    });
  });
});
