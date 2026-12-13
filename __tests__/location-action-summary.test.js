/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, ...props }) => require('react').createElement('a', { href, ...props }, children) }));
const Summary = require('../components/locations/LocationActionSummary').default;

describe('Location activity preview', () => {
  let container, root;
  beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
  test('features each category and retains older items in the same list', async () => {
    await act(async () => root.render(React.createElement(Summary, {
      polls: [
        { id: 1, title: 'Closed vote', status: 'closed', createdAt: '2026-10-03' },
        { id: 2, title: 'Active vote', status: 'active', createdAt: '2026-01-01' },
      ],
      suggestions: [{ id: 3, title: 'Older proposal', createdAt: '2026-09-01' }, { id: 4, title: 'New proposal', createdAt: '2026-10-02' }],
      news: [{ id: 5, title: 'Latest news', createdAt: '2026-10-03' }],
      articles: [{ id: 6, title: 'Old article', createdAt: '2026-08-01' }],
    })));
    expect([...container.querySelectorAll('h3')].map(el => el.textContent)).toEqual(['Active vote', 'Latest news', 'Old article', 'New proposal', 'Older proposal']);
    expect(container.querySelectorAll('a')).toHaveLength(5);
    expect(container.querySelector('a[href="/suggestions/4"]')).toBeTruthy();
    expect(container.textContent).not.toContain('Closed vote');
    expect(container.textContent).toContain('Old article');
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelector('a[href="/register"]')).toBeNull();
  });
  test('combines overlapping poll deadlines once and keeps real events with the same title', async () => {
    const start = '2099-01-10T12:00:00Z';
    await act(async () => root.render(React.createElement(Summary, {
      polls: [{id: 4, title: 'Town meeting', deadline: start, status: 'active'}],
      events: [
        {source: 'poll-deadline', sourceId: 4, title: 'Town meeting', href: '/polls/4', start},
        {source: 'poll-deadline', sourceId: 7, title: 'Other vote', href: '/polls/7', start},
        {source: 'location-event', id: 8, title: 'Town meeting', href: '/events/8', start},
      ],
    })));
    expect(container.querySelectorAll('a[href^="/polls/4"]')).toHaveLength(1);
    expect(container.querySelectorAll('a[href^="/polls/7"]')).toHaveLength(1);
    expect(container.querySelector('a[href="/events/8"]')).toBeTruthy();
    expect(container.querySelectorAll('article')).toHaveLength(3);
  });
  test('labels analyses and ordinary articles by their own types', async () => {
    await act(async () => root.render(React.createElement(Summary, {
      articles: [
        { id: 6, title: 'Ordinary article', type: 'articles' },
        { id: 7, title: 'Policy analysis', type: 'analysis' },
      ],
    })));
    const label = (id) => container.querySelector(`a[href^="/articles/${id}-"]`).closest('article').querySelector('p').textContent;
    expect(label(6)).toBe('Άρθρο');
    expect(label(7)).toBe('Ανάλυση');
  });
  test('shows one quiet-state message without zero counters or repeated actions', async () => {
    await act(async () => root.render(React.createElement(Summary)));
    expect(container.textContent).toContain('πρώτη πρόταση');
    expect(container.querySelectorAll('a')).toHaveLength(0);
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });
  test('does not show an empty-state message while data is loading', async () => {
    await act(async () => root.render(React.createElement(Summary, { loading: true })));
    expect(container.querySelector('[role="status"]')).toBeTruthy();
    expect(container.textContent).not.toContain('πρώτη πρόταση');
  });
});
