/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('next-intl', () => ({
  useTranslations: () => key => key,
  useFormatter: () => ({ number: String }),
}));

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
  };
});

const EntityEmbedView = require('../components/embed/EntityEmbedView').default;

describe('EntityEmbedView', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    document.body.innerHTML = '';
  });

  test('daily ballot retries errors, submits to the displayed poll as guest and reveals results', async () => {
    const entity = {
      id: 8, title: 'Question', status: 'active', visibility: 'public',
      voteRestriction: 'anyone', resultsVisibility: 'after_vote',
      options: [{ id: 1, text: 'Yes' }, { id: 2, text: 'No' }],
    };
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({
        success: true, data: { voteCounts: { 1: 2 }, authenticatedVoteCounts: { 1: 1 } },
      }) });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(React.createElement(EntityEmbedView, { entityType: 'polls', entity, daily: true })));
    expect(container.textContent).toContain('Δημοσκόπηση της ημέρας');
    expect(container.querySelector('button').disabled).toBe(true);
    await act(async () => container.querySelector('input[type="checkbox"]').click());
    await act(async () => container.querySelector('input').click());
    await act(async () => container.querySelector('button').click());
    expect(container.querySelector('[role=alert]')).toBeTruthy();
    await act(async () => container.querySelector('button').click());
    expect(global.fetch).toHaveBeenCalledWith('/api/polls/8/vote', expect.objectContaining({
      credentials: 'omit', body: JSON.stringify({ optionId: 1, embedded: true, voteConsent: 'poll-v1', identityVisibility: 'anonymous' }),
    }));
    expect(container.querySelector('[role=status]')).toBeTruthy();
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('vote_breakdown.guest');
    await act(async () => root.unmount());
  });

  test('renders poll embed content and open link', async () => {
    const entity = {
      id: 5,
      title: 'Δοκιμαστική δημοσκόπηση',
      description: 'Σύντομη περιγραφή',
      status: 'active',
      visibility: 'public',
      resultsVisibility: 'always',
      createdAt: '2026-05-18T00:00:00.000Z',
      location: { name: 'Αθήνα' },
      options: [
        { id: 1, text: 'Ναι', voteCount: 8 },
        { id: 2, text: 'Όχι', voteCount: 2 },
      ],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(EntityEmbedView, { entityType: 'polls', entity }));
    });

    expect(container.textContent).toContain('Appofasi embed');
    expect(container.textContent).toContain('Δοκιμαστική δημοσκόπηση');
    expect(container.textContent).toContain('Αποτελέσματα');
    expect(container.textContent).toContain('Άνοιγμα δημοσκόπησης');

    const link = container.querySelector('a[href="/polls/5-δοκιμαστική-δημοσκόπηση"]');
    expect(link).toBeTruthy();

    await act(async () => {
      root.unmount();
    });
  });
});
