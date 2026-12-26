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
const PersonHistoryEditor = require('../components/admin/PersonHistoryEditor').default;
const PersonTimeline = require('../components/profile/public/PersonTimeline').default;

test('only role dates are optional and roles retain sources and known end dates', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const role = { kind: 'role', key: 'journalist', source: 'https://example.org/news' };
  try {
    await act(async () => root.render(React.createElement(PersonHistoryEditor, {
      value: [role, { kind: 'activity' }], onChange: jest.fn(),
    })));
    const [job, event] = container.querySelectorAll('fieldset');
    expect(job.querySelector('input[type=date]').required).toBe(false);
    expect(event.querySelector('input[type=date]').required).toBe(true);
    await act(async () => root.render(React.createElement(PersonTimeline, {
      profile: { publicRoles: [role, { ...role, end: '2021-12-31' }] },
    })));
    expect(container.querySelector('ul a[href="https://example.org/news"]')).toBeTruthy();
    expect(container.querySelector('ol').textContent).toContain('Έως 31/12/2021');
  } finally {
    await act(async () => root.unmount());
  }
});

test('role shortcuts replace the previous role and keep the search', async () => {
  window.history.replaceState(null, '', '/users?search=test&role=actor&page=2');
  authAPI.getDirectory.mockResolvedValue({ data: {} });
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = () => act(async () => root.render(React.createElement(PersonDirectory)));
  try {
    await render();
    const buttons = container.querySelectorAll('[aria-label="Επιλογή ιδιότητας"] button');
    expect(buttons[5].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[4].textContent).toBe('Ευρωβουλευτές');
    for (const [index, role] of [[1, 'minister'], [2, 'mayor'], [3, 'parliamentary'], [4, 'mep'], [5, 'actor'], [6, 'journalist'], [0, '']]) {
      await act(async () => buttons[index].click());
      await render();
      expect(window.location.search).toBe('?search=test' + (role ? '&role=' + role : ''));
      expect(buttons[index].getAttribute('aria-pressed')).toBe('true');
    }
  } finally {
    await act(async () => root.unmount());
    window.history.replaceState(null, '', '/');
    authAPI.getDirectory.mockClear();
  }
});

test('a saved link selects the grouped role and discards the retired status filter', async () => {
  const oldRole = 'org-αναπληρωτρια υπουργος';
  window.history.replaceState(null, '', '/users?' + new URLSearchParams({ role: oldRole, status: 'current' }));
  authAPI.getDirectory.mockResolvedValue({ data: {
    selectedRoles: ['alternate_minister'],
    counts: { role: { alternate_minister: 1 }, org: { 'Υπουργείο Υγείας': 1 } },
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
    expect([...authAPI.getDirectory.mock.calls[0][0]]).toEqual([['role', oldRole], ['countryCode', 'GR']]);
    const button = name => Array.from(container.querySelectorAll('button')).find(b => b.textContent.includes(name));
    expect(button('Αναπληρωτής Υπουργός')).toBeTruthy();
    expect(container.textContent).not.toContain('Ενεργές');
    await act(async () => button('Περισσότερα φίλτρα').click());
    await act(async () => button('Φορέας').click());
    await act(async () => container.querySelector('input[type="checkbox"]').click());
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      role: 'alternate_minister', org: 'Υπουργείο Υγείας',
    });
  } finally {
    await act(async () => root.unmount());
    window.history.replaceState(null, '', '/');
  }
});
test('selects sibling areas, removes one chip and switches views without refetching', async () => {
  window.history.replaceState(null, '', '/users?page=2');
  authAPI.getDirectory.mockClear();
  authAPI.getDirectory.mockResolvedValue({ data: {
    filters: { area: ['loc:1', 'loc:2', 'loc:3'] },
    counts: { area: { 'loc:1': 2, 'loc:2': 1, 'loc:3': 1 } },
    locations: [
      { id: 1, label: 'Αττική' }, { id: 2, label: 'Αθήνα', parent: 1 }, { id: 3, label: 'Πειραιάς', parent: 1 },
    ],
    profiles: [{ name: 'Δοκιμή', href: '/users/test', id: 1, expertise: [], parties: [] }],
  } });
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = () => act(async () => root.render(React.createElement(PersonDirectory)));
  async function click(selector) {
    await act(async () => container.querySelector(selector).click());
    await render();
  }
  try {
    await render();
    expect(container.querySelector('table').textContent).toContain('Δοκιμή');
    await click('[aria-label="Κάρτες"]');
    expect(container.querySelector('article')).toBeTruthy();
    expect(authAPI.getDirectory).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain('page=2');
    await click('#people-filters button:nth-child(3)');
    await click('[aria-label="Υποπεριοχές · Αττική"]');
    await click('#directory-options label input');
    await click('#directory-options input[type=checkbox]:not(:checked)');
    expect([...authAPI.getDirectory.mock.calls.at(-1)[0]]).toEqual([['area', 'loc:2'], ['area', 'loc:3'], ['countryCode', 'GR']]);
    expect(window.location.search).not.toContain('page');
    await click('[aria-label="Αφαίρεση · Περιοχή αρμοδιότητας · Αθήνα"]');
    expect([...authAPI.getDirectory.mock.calls.at(-1)[0]]).toEqual([['area', 'loc:3'], ['countryCode', 'GR']]);
  } finally {
    await act(async () => root.unmount());
    window.history.replaceState(null, '', '/');
  }
});
