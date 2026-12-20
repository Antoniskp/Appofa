/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const CalendarView = require('../components/calendar/CalendarView').default;
const { calendarAPI } = require('@/lib/api/calendar');

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('category=other&location=1'),
  useRouter: () => ({}),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
jest.mock('@/lib/api/calendar', () => ({ calendarAPI: {
  list: jest.fn(), subscriptions: jest.fn(), setSubscription: jest.fn(),
} }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test('the embedded calendar stays nationwide and on topic when switching to month view', async () => {
  calendarAPI.list.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 0 } });
  calendarAPI.subscriptions.mockResolvedValue({ data: { categories: [], locations: [] } });
  calendarAPI.setSubscription.mockImplementation(async ({ subscribed }) => ({
    data: { categories: subscribed ? ['borrowers'] : [], locations: [] },
  }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(CalendarView, { fixedCategory: 'borrowers' })));
    expect(container.querySelector('a[href="/events/new?category=borrowers"]')).toBeTruthy();
    expect(calendarAPI.list.mock.calls[0][0].period).toBe('upcoming');
    await act(async () => container.querySelector('header button').click());
    expect(calendarAPI.setSubscription).toHaveBeenCalledWith({ category: 'borrowers', subscribed: true });
    expect(container.querySelector('a[href*="showCategories=borrowers"]')).toBeTruthy();
    await act(async () => container.querySelector('header button').click());
    expect(calendarAPI.setSubscription).toHaveBeenLastCalledWith({ category: 'borrowers', subscribed: false });
    expect(container.querySelector('a[href*="showCategories=borrowers"]')).toBeNull();
    await act(async () => container.querySelector('button[aria-pressed=false]').click());
    expect(calendarAPI.list.mock.calls.at(-1)[0].complete).toBe(true);
    expect(container.querySelector('a[href*="category=borrowers&date="]').getAttribute('href'))
      .toMatch(/date=\d{4}-\d{2}-\d{2}$/);
    for (const [filters] of calendarAPI.list.mock.calls) {
      expect(filters.categories).toBe('borrowers');
      expect(filters.localEvents).toBeUndefined();
      expect(filters.locationId).toBeUndefined();
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
