/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Dashboard = require('../app/admin/page').default;
const { useAdminQueues } = require('../hooks/useAdminQueues');
const { useFormatter } = require('next-intl');
const { adminWorkspace } = require('../messages/el.json');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, ...props }) => require('react').createElement('a', props, children) }));
jest.mock('next/navigation', () => ({ usePathname: () => '/admin' }));
jest.mock('../components/ProtectedRoute', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1, role: 'admin' } }) }));
jest.mock('../hooks/useAdminQueues', () => ({ useAdminQueues: jest.fn() }));
jest.mock('../lib/api', () => ({
  authAPI: { getAdminUsers: async () => ({ success: true, data: {
    stats: { total: 15, byRole: { admin: 2, moderator: 4, viewer: 7, editor: 2 } },
    users: [{ createdAt: '2025-12-30' }],
  } }) },
}));
jest.mock('next-intl', () => ({ ...jest.requireActual('../__mocks__/next-intl'), useFormatter: jest.fn() }));

test('prioritizes the oldest work, separates unavailable and empty queues, and links each role', async () => {
  const relativeTime = jest.fn(() => 'χθες');
  useFormatter.mockReturnValue({ number: String, dateTime: String, relativeTime });
  useAdminQueues.mockReturnValue({ data: {
    '/admin/reports': { count: 1, oldestAt: '2025-12-30', reports: [{ id: 42, createdAt: '2025-12-30' }] },
    '/admin/feedback': { count: 18, oldestAt: '2025-12-01' },
    '/admin/messages': { count: null },
    '/admin/candidates': { count: 0 },
    '/admin/founding-initiative': { count: 0 },
    '/admin/creators': { count: 0 },
    '/admin/persons/claims': { count: 0 },
    '/admin/removal-requests': { count: 0 },
  } });
  const container = document.createElement('main');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Dashboard)));
    expect(container.querySelector('main')).toBeNull();
    const section = container.querySelector('section[aria-label]');
    expect(section.querySelector('a').href).toContain('/admin/feedback?status=pending&sort=oldest');
    expect(section.querySelector('a[href*="messages"]').textContent).toContain(adminWorkspace.unavailable);
    expect(section.querySelector('details').open).toBe(false);
    expect(section.querySelectorAll('details a')).toHaveLength(5);
    expect(section.querySelector('a[href*="report=42"]')).toBeTruthy();
    expect(section.querySelector('a[href*="report=42"]').parentElement.textContent).toContain('χθες');
    expect(relativeTime).toHaveBeenCalledWith(new Date('2025-12-01'), new Date('2026-01-01'));
    for (const [, now] of relativeTime.mock.calls) expect(now).toEqual(new Date('2026-01-01'));
    for (const role of ['admin', 'regional_admin', 'moderator', 'viewer', 'editor']) {
      expect(container.querySelector(`a[href="/admin/users?role=${role}"]`)).toBeTruthy();
    }
    const input = container.querySelector('input[type="search"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'ΧΡΗΣΤΕΣ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('nav a[href="/admin/users"]')).toBeTruthy();
    expect(container.querySelector('nav a[href="/admin/messages"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
