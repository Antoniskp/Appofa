/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, MouseEvent */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
  };
});

jest.mock('@/lib/auth-context', () => ({
  useAuth: jest.fn(() => ({ user: null, loading: false })),
}));

jest.mock('@/lib/api', () => ({
  heroSettingsAPI: {
    get: jest.fn(),
    getSlides: jest.fn(),
  },
  pollAPI: {
    vote: jest.fn(),
  },
}));

jest.mock('@/hooks/useAsyncData', () => ({
  useAsyncData: jest.fn(),
}));

const { useAsyncData } = require('@/hooks/useAsyncData');
const { useAuth } = require('@/lib/auth-context');
const { pollAPI } = require('@/lib/api');
const HomeHero = require('../components/layout/HomeHero').default;

const { FeaturedLivePoll } = require('../components/layout/HomeHero');
const buildSlide = (linkUrl, linkText = 'Δες τώρα') => ({
  id: 1,
  title: 'Slide title',
  subtitle: 'Slide subtitle',
  linkUrl,
  linkText,
});

const renderHero = async (slide, props = {}) => {
  let callCount = 0;
  useAsyncData.mockImplementation((_, __, options = {}) => {
    callCount += 1;
    if (callCount === 1) {
      if (typeof options.onSuccess === 'function') {
        options.onSuccess({ success: false });
      }
      return { data: null, loading: false };
    }
    const slides = Array.isArray(slide) ? slide : (slide ? [slide] : []);
    return { data: slides, loading: false };
  });

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(props.featuredPoll ? React.createElement(FeaturedLivePoll, { poll: props.featuredPoll }) : React.createElement(HomeHero));
  });

  return { container, root };
};

describe('HomeHero CTA link behavior', () => {
  afterEach(async () => {
    useAsyncData.mockReset();
    useAuth.mockReset();
    pollAPI.vote.mockReset();
    useAuth.mockReturnValue({ user: null, loading: false });
    document.body.innerHTML = '';
  });

  test.each([
    [null, '/locations'],
    [{ username: 'citizen' }, '/profile#location-politics'],
    [{ username: 'citizen', homeLocation: { id: 1, name: 'Άρτα' } }, '/locations/1'],
  ])('prioritizes local topics and keeps extra links below the hero for %j', async (user, href) => {
    useAuth.mockReturnValue({ user, loading: false });
    const { container, root } = await renderHero();
    expect(container.querySelector('a[href="/quiz"]').textContent).toContain(require('../messages/el.json').policyQuiz.cta);
    const hero = container.querySelector('section');
    const links = [...hero.querySelectorAll('a')];
    expect(links.map(link => link.getAttribute('href'))).toEqual([href, '/quiz']);
    expect(links[0].classList.contains('bg-copper')).toBe(true);
    expect(links[1].classList.contains('bg-copper')).toBe(false);
    const nav = container.querySelector('section + nav');
    expect(nav.querySelector('a[href="/contribute/ai"]').textContent).toContain(require('../messages/el.json').static_pages.ai_title);
    expect(nav.querySelector(user ? 'a[href="/polls"]' : 'a[href="/register"]')).toBeTruthy();
    expect(container.querySelector('a[href="/political-leaders"]').textContent).toContain(require('../messages/el.json').politicalLeaders.title);
    expect(container.querySelector('a[href="/invitations"]').textContent).toContain(require('../messages/el.json').platformGuide.pages.invitations.title);
    await act(async () => root.unmount());
  });

  test('renders internal CTA links without opening a new tab', async () => {
    const { container, root } = await renderHero(buildSlide('/polls'));
    const ctaLink = container.querySelector('a[href="/register"]');

    expect(ctaLink).toBeTruthy();
    expect(ctaLink.getAttribute('target')).toBeNull();
    expect(ctaLink.getAttribute('rel')).toBeNull();

    await act(async () => {
      root.unmount();
    });
  });

  test('uses a stable headline and primary actions even when slides contain promotional claims', async () => {
    const { container, root } = await renderHero(buildSlide('https://example.com'));
    expect(container.querySelector('h1').textContent).toBe('Δες τι συμβαίνει στην περιοχή σου. Ψήφισε και πρότεινε λύσεις.');
    expect(container.querySelector('a[href="/locations"]')).toBeTruthy();
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.textContent).toContain('Δεν είναι επίσημες αποφάσεις');
    await act(async () => root.unmount());
  });

  test('lets users vote in the featured poll without navigating away', async () => {
    const featuredPoll = {
      id: 42,
      title: 'Ποιο μοντέλο συμμετοχής σε εκφράζει περισσότερο;',
      description: 'Διάλεξε τι σε εκφράζει.',
      status: 'active',
      voteRestriction: 'anyone',
      options: [
        { id: 1, text: 'Περισσότερη άμεση δημοκρατία', voteCount: 2 },
        { id: 2, text: 'Το υπάρχον κομματικό σύστημα', voteCount: 1 },
      ],
    };
    pollAPI.vote.mockResolvedValue({
      success: true,
      data: { voteCounts: { 1: 3, 2: 1 } },
    });

    const { container, root } = await renderHero(buildSlide('/polls'), { featuredPoll });
    const voteButton = [...container.querySelectorAll('button')]
      .find((button) => button.textContent.includes('Περισσότερη άμεση δημοκρατία'));

    expect(voteButton).toBeTruthy();
    expect(voteButton.closest('a')).toBeNull();
    expect(container.querySelector('a[href="/polls/42-ποιο-μοντέλο-συμμετοχής-σε-εκφράζει-περισσότερο"]').textContent).toContain('Αποτελέσματα');

    await act(async () => {
      voteButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(pollAPI.vote).toHaveBeenCalledWith(42, 1);
    expect(container.textContent).toContain('75%');
    expect(container.textContent).toContain('4 ψήφοι');

    await act(async () => {
      root.unmount();
    });
  });

  test('shows primary actions to guests', async () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    const { container, root } = await renderHero(buildSlide('/polls'));

    expect(container.textContent).toContain('Δημιούργησε δωρεάν λογαριασμό');
    expect(container.querySelector('a[href="/register"]')).toBeTruthy();
    expect(container.querySelector('a[href="/locations"]')).toBeTruthy();
    expect(container.querySelector('a[href="/polls?voteRestriction=anyone"]')).toBeFalsy();
    expect(container.querySelector('a[href="/polls"]')).toBeFalsy();
    expect(container.textContent).not.toContain('Γίνε Moderator');

    await act(async () => {
      root.unmount();
    });
  });

  test('prompts members without an area to set it in their profile', async () => {
    useAuth.mockReturnValue({ user: { id: 1, username: 'member' }, loading: false });
    const { container, root } = await renderHero();
    expect(container.querySelector('h1').textContent).toBe('Επίλεξε την περιοχή σου');
    expect(container.querySelector('a[href="/profile#location-politics"]')).toBeTruthy();
    await act(async () => root.unmount());
  });

  test('recognizes a saved area without a slug', async () => {
    useAuth.mockReturnValue({ user: { id: 1, homeLocationId: 42, homeLocation: { id: 42, name: 'Αθήνα' } }, loading: false });
    const { container, root } = await renderHero();
    expect(container.querySelector('h1').textContent).toContain('Αθήνα');
    expect(container.querySelector('a[href="/locations/42"]').textContent).toContain('Δες τα θέματα');
    expect(container.querySelector('a[href="/profile#location-politics"]').textContent).toBe('Αλλαγή περιοχής');
    expect(container.textContent).not.toContain('Επίλεξε την περιοχή σου');
    await act(async () => root.unmount());
  });

  test('links returning users to their area and followed issues', async () => {
    useAuth.mockReturnValue({
      user: {
        role: 'admin',
        username: 'admin-user',
        homeLocation: { slug: 'athens' },
      },
      loading: false,
    });
    const { container, root } = await renderHero(buildSlide('/suggestions'));

    expect(container.querySelector('a[href="/locations/athens"]')).toBeTruthy();
    expect(container.querySelector('a[href="/polls"]')).toBeTruthy();
    expect(container.querySelector('a[href="/admin"]')).toBeFalsy();
    expect(container.querySelector('a[href="/following"]')).toBeTruthy();
    expect(container.textContent).not.toContain('Admin / Moderator');

    await act(async () => {
      root.unmount();
    });
  });
});
