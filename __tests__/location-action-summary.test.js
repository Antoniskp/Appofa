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
  test('includes each available content category with at most four real links', async () => {
    await act(async () => root.render(React.createElement(Summary, {
      polls: [
        { id: 1, title: 'Closed vote', status: 'closed', createdAt: '2026-10-03' },
        { id: 2, title: 'Active vote', status: 'active', createdAt: '2026-01-01' },
      ],
      suggestions: [{ id: 3, title: 'Older proposal', createdAt: '2026-09-01' }, { id: 4, title: 'New proposal', createdAt: '2026-10-02' }],
      news: [{ id: 5, title: 'Latest news', createdAt: '2026-10-03' }],
      articles: [{ id: 6, title: 'Old article', createdAt: '2026-08-01' }],
    })));
    expect([...container.querySelectorAll('h3')].map(el => el.textContent)).toEqual(['Active vote', 'Latest news', 'Old article', 'New proposal']);
    expect(container.querySelectorAll('a')).toHaveLength(4);
    expect(container.querySelector('a[href="/suggestions/4"]')).toBeTruthy();
    expect(container.textContent).not.toContain('Closed vote');
    expect(container.textContent).toContain('Old article');
    expect(container.querySelectorAll('img')).toHaveLength(2);
    expect(container.querySelector('a[href="/register"]')).toBeNull();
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
  test('links straight to the video canonical instead of the article alias', async () => {
    await act(async () => root.render(React.createElement(Summary, {
      articles: [{ id: 94, title: 'Greek Islands', type: 'video' }],
    })));
    expect(container.querySelector('a[href="/videos/94-greek-islands"]')).toBeTruthy();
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
