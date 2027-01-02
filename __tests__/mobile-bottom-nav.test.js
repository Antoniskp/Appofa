/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window, KeyboardEvent, MouseEvent */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mockPathname = '/';
let mockAuthUser = null;

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, ...props }) =>
      React.createElement('a', { href, ...props }, children),
  };
});

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ user: mockAuthUser, loading: false }),
}));

jest.mock('@/components/ui/LoginLink', () => {
  const React = require('react');
  return function LoginLinkMock({ children, ...props }) {
    return React.createElement('a', { href: '/login', ...props }, children);
  };
});

const MobileBottomNav = require('../components/layout/MobileBottomNav').default;

describe('MobileBottomNav', () => {
  let container;
  let root;

  const render = async () => {
    await act(async () => {
      root.render(React.createElement(MobileBottomNav));
    });
  };

  beforeEach(async () => {
    mockPathname = '/';
    mockAuthUser = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    document.body.innerHTML = '';
  });

  test('renders a nav element with accessible label', () => {
    const nav = container.querySelector('nav');
    expect(nav).toBeTruthy();
    expect(nav.getAttribute('aria-label')).toBeTruthy();
  });

  test('renders five tab destinations', () => {
    const nav = container.querySelector('nav');
    // Home link
    expect(nav.querySelector('a[href="/"]')).toBeTruthy();
    // Explore link
    expect(nav.querySelector('a[href="/news"]')).toBeTruthy();
    // Participate button
    expect(nav.querySelector('button[aria-haspopup="dialog"]')).toBeTruthy();
    // My area link (guests go to /locations)
    expect(nav.querySelector('a[href="/locations"]')).toBeTruthy();
    // You link (guest → login)
    expect(nav.querySelector('a[href="/login"]')).toBeTruthy();
  });

  test('Home tab is active on "/"', () => {
    mockPathname = '/';
    const homeLink = container.querySelector('a[href="/"]');
    expect(homeLink).toBeTruthy();
    expect(homeLink.className).toContain('text-blue-700');
  });

  test('Explore tab is active on /news', async () => {
    mockPathname = '/news';
    await render();
    const exploreLink = container.querySelector('a[href="/news"]');
    expect(exploreLink.className).toContain('text-blue-700');
  });

  test.each(['/articles/some-article', '/analyses'])('Explore tab is active on %s', async (pathname) => {
    mockPathname = pathname;
    await render();
    const exploreLink = container.querySelector('a[href="/news"]');
    expect(exploreLink.className).toContain('text-blue-700');
  });

  test('Explore tab is NOT active on /', () => {
    mockPathname = '/';
    const exploreLink = container.querySelector('a[href="/news"]');
    expect(exploreLink.className).not.toContain('text-blue-700');
  });

  test('Participate button has aria-expanded=false initially', () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  test('clicking Participate button opens the action sheet', async () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const sheet = container.querySelector('[role="dialog"]');
    expect(sheet).toBeTruthy();
    expect(sheet.getAttribute('aria-modal')).toBe('true');
  });

  test.each([false, true])('shows media shortcuts before quick actions and resets More on reopen (member: %s)', async member => {
    mockAuthUser = member ? { username: 'demo' } : null;
    mockPathname = '/contribute/ai';
    await render();
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => btn.click());
    const links = () => Array.from(container.querySelectorAll('[role="dialog"] a'), a => a.getAttribute('href'));
    const primary = ['/cameras', '/videos/new', '/citizens-parliament', '/polls', member ? '/suggestions/new' : '/suggestions', '/suggestions/new/report'];
    expect(links()).toEqual(primary);
    const more = container.querySelector('button[aria-controls="participate-more"]');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    await act(async () => more.click());
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(links()).toEqual([
      ...primary, '/feedback?from=%2Fcontribute%2Fai', ...(member ? ['/suggestions'] : []),
      '/civic-questions', '/funds', '/positions', '/elections/political-parties', '/organizations',
    ]);
    await act(async () => container.querySelector('[role="dialog"] button[aria-label]').click());
    await act(async () => btn.click());
    expect(links()).toEqual(primary);
  });

  test.each(['/cameras', '/videos/new', '/videos/42'])('highlights one tab for %s', async pathname => {
    mockPathname = pathname;
    await render();
    const news = container.querySelector('a[href="/news"]');
    const participate = container.querySelector('button[aria-haspopup="dialog"]');
    expect(news.hasAttribute('aria-current')).toBe(pathname === '/videos/42');
    expect(participate.querySelector('.bg-blue-700') !== null).toBe(pathname !== '/videos/42');
  });

  test('action sheet does NOT show suggestions/new for guests', async () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const sheet = container.querySelector('[role="dialog"]');
    expect(sheet.querySelector('a[href="/suggestions/new"]')).toBeNull();
  });

  test('action sheet closes when backdrop is clicked', async () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();

    // The backdrop is the div with aria-hidden=true right before the dialog
    const backdrop = container.querySelector('[aria-hidden="true"].fixed.inset-0');
    await act(async () => {
      backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  test('action sheet has a close button', async () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const sheet = container.querySelector('[role="dialog"]');
    const closeBtn = sheet.querySelector('button[aria-label]');
    expect(closeBtn).toBeTruthy();

    await act(async () => {
      closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  test('crossing the desktop breakpoint closes the sheet and restores scrolling', async () => {
    const original = window.matchMedia;
    const media = { matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() };
    window.matchMedia = jest.fn(() => media);
    const previousOverflow = document.body.style.overflow;
    try {
      const button = container.querySelector('button[aria-haspopup="dialog"]');
      await act(async () => button.click());
      expect(document.body.style.overflow).toBe('hidden');
      expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 768px)');
      const listener = media.addEventListener.mock.calls[0][1];
      media.matches = true;
      await act(async () => listener());
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      expect(document.body.style.overflow).toBe(previousOverflow);
      expect(media.removeEventListener).toHaveBeenCalledWith('change', listener);
    } finally {
      window.matchMedia = original;
    }
  });

  test('action sheet closes on Escape key', async () => {
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  test('action sheet keeps keyboard focus inside the dialog', async () => {
    const outsideLink = document.createElement('a');
    outsideLink.href = '/outside';
    document.body.appendChild(outsideLink);

    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const sheet = container.querySelector('[role="dialog"]');
    const focusableElements = sheet.querySelectorAll('a[href], button:not([disabled])');
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    const pressTab = shiftKey => document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey,
      bubbles: true,
    }));

    await act(async () => {
      outsideLink.focus();
      pressTab(false);
    });
    expect(document.activeElement).toBe(firstElement);

    await act(async () => {
      lastElement.focus();
      pressTab(false);
    });
    expect(document.activeElement).toBe(firstElement);

    await act(async () => {
      firstElement.focus();
      pressTab(true);
    });
    expect(document.activeElement).toBe(lastElement);
  });

  test('authenticated user sees /profile link for You tab', async () => {
    mockAuthUser = { username: 'demo', homeLocation: null };
    await render();
    expect(container.querySelector('a[href="/profile"]')).toBeTruthy();
  });

  test('authenticated user with home location sees location link for My area', async () => {
    mockAuthUser = { username: 'demo', homeLocation: { slug: 'athens' } };
    await render();
    expect(container.querySelector('a[href="/locations/athens"]')).toBeTruthy();
  });

  test('authenticated user sees suggestions/new in action sheet', async () => {
    mockAuthUser = { username: 'demo', homeLocation: null };
    await render();
    const btn = container.querySelector('button[aria-haspopup="dialog"]');
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const sheet = container.querySelector('[role="dialog"]');
    expect(sheet.querySelector('a[href="/suggestions/new"]')).toBeTruthy();
  });

  test('My area tab is active when on user home location route', async () => {
    mockAuthUser = { username: 'demo', homeLocation: { slug: 'athens' } };
    mockPathname = '/locations/athens';
    await render();
    const locationLink = container.querySelector('a[href="/locations/athens"]');
    expect(locationLink).toBeTruthy();
    expect(locationLink.className).toContain('text-blue-700');
  });
});
