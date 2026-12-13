/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global window, document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
jest.mock('next-intl', () => ({ useTranslations: () => key => key }));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: null, loading: false }) }));
jest.mock('@/lib/api', () => ({
  authAPI: { getPublicUserStats: async () => ({ data: {} }), getDirectory: jest.fn() },
}));

const { authAPI } = require('@/lib/api');
const PersonDirectory = require('../app/users/PersonDirectory').default;

test('a saved link selects the grouped role and discards the retired status filter', async () => {
  const oldRole = 'org-αναπληρωτρια υπουργος';
  window.history.replaceState(null, '', '/users?' + new URLSearchParams({ role: oldRole, status: 'current' }));
  authAPI.getDirectory.mockResolvedValue({ data: {
    selectedRole: 'alternate_minister',
    filters: {
      role: [['alternate_minister', 'Αναπληρωτής Υπουργός']],
      org: ['Υπουργείο Υγείας'],
      status: [['current', 'Ενεργές']],
    },
  } });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(PersonDirectory)));
    expect(authAPI.getDirectory).toHaveBeenCalledWith({ role: oldRole });
    const selects = container.querySelectorAll('#people-filters select');
    expect(selects).toHaveLength(2);
    expect(selects[0].value).toBe('alternate_minister');
    expect(selects[0].options).toHaveLength(2);
    await act(async () => {
      selects[1].value = 'Υπουργείο Υγείας';
      selects[1].dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      role: 'alternate_minister', org: 'Υπουργείο Υγείας',
    });
  } finally {
    await act(async () => root.unmount());
    window.history.replaceState(null, '', '/');
  }
});
