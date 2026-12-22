/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const mockParty = {
  id: 1, type: 'party', name: 'Test Party', slug: 'test-party', isPublic: true,
  logo: '/party-logo.png',
  description: 'Party history\nPolitical identity\nFounding members',
};
let mockUser;
jest.mock('next/navigation', () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
jest.mock('next-intl', () => ({ useTranslations: () => key => key, useFormatter: () => ({}) }));
jest.mock('next/dynamic', () => () => () => null);
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/hooks/useAsyncData', () => ({
  useAsyncData: (_, deps, { initialData }) => ({ data: initialData ?? mockParty }),
}));
jest.mock('@/lib/api/positions', () => ({ positionAPI: { summary: async () => ({ data: null }) } }));
jest.mock('@/components/articles/ProfileRelatedVideos', () => () => null);
jest.mock('@/components/articles/ProfileRelatedNews', () => () => null);

const Comparison = require('@/components/political/PoliticalPartyComparison').default;
const Profile = require('@/app/organizations/[slug]/page').default;

describe('party membership', () => {
  let container, root;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  test('the card links to the profile once through the party name and logo', async () => {
    await act(async () => root.render(createElement(Comparison, { parties: [mockParty] })));
    const profile = '/organizations/' + mockParty.slug;
    const links = container.querySelectorAll(`article a[href="${profile}"]`);
    expect(links).toHaveLength(1);
    expect(container.querySelectorAll(`article a[href="${profile}?tab=tab_ballots"]`)).toHaveLength(1);
    expect(links[0].querySelector('h2').textContent).toBe(mockParty.name);
    expect(links[0].querySelector('img').getAttribute('src')).toBe(mockParty.logo);
    expect(container.querySelector('a[href^="/positions?"]')).not.toBeNull();
  });

  test('the directory opens the correct representative form while the profile offers a separate membership action', async () => {
    await act(async () => root.render(createElement(Comparison, { parties: [mockParty] })));
    const select = container.querySelector('select[aria-label="party_select"]');
    await act(async () => {
      select.value = mockParty.slug;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.querySelector('details a').getAttribute('href')).toBe('/organizations/test-party/claim');
  });

  test('approved representatives can open the management dashboard and find feedback and cabinet tools', async () => {
    mockUser = { id: 2 };
    mockParty.partyAccess = { representative: true, claimStatus: 'approved' };
    try {
      const params = Promise.resolve({ slug: mockParty.slug });
      await act(async () => root.render(createElement(Profile, { params })));
      container.querySelector('#organization-sections').scrollIntoView = jest.fn();
      expect(container.querySelector('a[href$="/claim"]')).toBeNull();
      await act(async () => Array.from(container.querySelectorAll('header button')).find(el => el.textContent === 'tab_dashboard').click());
      expect(container.querySelector('textarea[name="description"]').value).toBe(mockParty.description);
      expect(container.querySelector('a[href="/feedback"]')).not.toBeNull();
      expect(container.querySelector('section').textContent).toContain('tab_cabinet');
      expect(container.querySelector('section').textContent).toContain('tab_finances');
    } finally {
      delete mockParty.partyAccess;
    }
  });

  test.each([[null, 'login_to_manage_membership'], [{ id: 2 }, 'join']])(
    'the profile shortcut opens the membership controls for %j',
    async (user, action) => {
      mockUser = user;
      const params = Promise.resolve({ slug: mockParty.slug });
      await act(async () => root.render(createElement(Profile, { params })));
      const section = container.querySelector('#organization-sections');
      section.scrollIntoView = jest.fn();
      const shortcut = container.querySelector('button[aria-label="party_membership_for"]');
      await act(async () => shortcut.click());
      expect(section.scrollIntoView).toHaveBeenCalled();
      expect(Array.from(container.querySelectorAll('a,button'), el => el.textContent)).toContain(action);
    }
  );

  test('the complete description appears only in the information tab', async () => {
    mockUser = null;
    const params = Promise.resolve({ slug: mockParty.slug });
    await act(async () => root.render(createElement(Profile, { params })));
    expect(container.textContent).not.toContain(mockParty.description);

    container.querySelector('#organization-sections').scrollIntoView = jest.fn();
    const info = Array.from(container.querySelectorAll('nav button')).find(el => el.textContent === 'tab_info');
    await act(async () => info.click());
    const description = container.querySelector('h2 + p');
    expect(description.textContent).toBe(mockParty.description);
    expect(description.className).not.toContain('line-clamp');
  });

  test('profile counts open sections and the secondary menu respects visitor permissions', async () => {
    mockUser = null;
    const params = Promise.resolve({ slug: mockParty.slug });
    await act(async () => root.render(createElement(Profile, { params })));
    container.querySelector('#organization-sections').scrollIntoView = jest.fn();
    const nav = container.querySelector('nav');
    await act(async () => container.querySelector('button[aria-label^="summary_branches"]').click());
    expect(nav.querySelector('[aria-current]').textContent).toBe('tab_info');
    expect(container.textContent).toContain('sub_organizations');
    const menu = nav.querySelector('details');
    expect(menu.textContent).not.toContain('tab_analytics');
    expect(menu.textContent).toContain('tab_official_posts');
    expect(menu.textContent).toContain('tab_finances');
    await act(async () => menu.querySelector('summary').click());
    expect(menu.open).toBe(true);
    await act(async () => Array.from(menu.querySelectorAll('button')).find(el => el.textContent === 'tab_polls').click());
    expect(menu.open).toBe(false);
    expect(container.querySelector('h2').textContent).toBe('tab_polls');
  });
});
