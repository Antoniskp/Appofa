/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next-intl', () => ({
  useTranslations: () => (key) => key,
}));

const CookieBanner = require('../components/layout/CookieBanner').default;

function getButton(container, text) {
  return Array.from(container.querySelectorAll('button')).find((button) => button.textContent === text);
}

async function click(element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('CookieBanner component', () => {
  let container;
  let root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    document.body.innerHTML = '';
  });

  test('first visit shows banner and analytics is off until the visitor opts in', async () => {
    await act(async () => {
      root.render(React.createElement(CookieBanner));
    });

    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    await click(getButton(container, 'manage_preferences'));

    const switches = container.querySelectorAll('[role="switch"]');
    expect(switches[1].getAttribute('aria-checked')).toBe('false');
  });

  test('an older Google Analytics choice stays saved without opting into new analytics', async () => {
    const saved = JSON.stringify({ analytics: true, functional: true });
    localStorage.setItem('gdpr_consent', saved);
    await act(async () => { root.render(React.createElement(CookieBanner)); });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => { window.dispatchEvent(new CustomEvent('open-cookie-settings')); });
    const switches = container.querySelectorAll('[role="switch"]');
    expect(switches[1].getAttribute('aria-checked')).toBe('false');
    expect(switches[2].getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('gdpr_consent')).toBe(saved);
  });

  test.each(['accept_all', 'reject_non_essential'])('%s survives a remount', async (choice) => {
    await act(async () => { root.render(React.createElement(CookieBanner)); });
    await click(getButton(container, choice));
    await act(async () => { root.render(React.createElement(CookieBanner, { key: 'next' })); });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  test.each(['storage', 'pageshow'])('refreshes a stale banner on %s', async (type) => {
    await act(async () => { root.render(React.createElement(CookieBanner)); });
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    localStorage.setItem('gdpr_consent', JSON.stringify({ version: 2, analytics: false }));
    await act(async () => {
      window.dispatchEvent(type === 'storage'
        ? new StorageEvent(type, { key: 'gdpr_consent' })
        : new PageTransitionEvent(type, { persisted: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  test('reopening cookie settings can opt back in and out', async () => {
    await act(async () => {
      root.render(React.createElement(CookieBanner));
    });

    await click(getButton(container, 'reject_non_essential'));
    expect(JSON.parse(localStorage.getItem('gdpr_consent'))).toEqual(
      expect.objectContaining({ analytics: false, functional: false })
    );

    await act(async () => {
      window.dispatchEvent(new CustomEvent('open-cookie-settings'));
    });
    await click(container.querySelectorAll('[role="switch"]')[1]);
    await click(getButton(container, 'save_preferences'));
    expect(JSON.parse(localStorage.getItem('gdpr_consent'))).toEqual(
      expect.objectContaining({ analytics: true })
    );

    await act(async () => {
      window.dispatchEvent(new CustomEvent('open-cookie-settings'));
    });
    await click(container.querySelectorAll('[role="switch"]')[1]);
    await click(getButton(container, 'save_preferences'));
    expect(JSON.parse(localStorage.getItem('gdpr_consent'))).toEqual(
      expect.objectContaining({ analytics: false })
    );
  });
});
