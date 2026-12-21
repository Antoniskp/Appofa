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

jest.mock('@/lib/api', () => ({
  authAPI: { getDirectory: jest.fn() },
  locationRoleAPI: {
    getRoles: jest.fn(),
  },
}));

const LocationSections = require('../components/LocationSections').default;
const { default: LocationRoles, RepresentativeDirectories, isGreekMepSection } = require('../components/LocationRoles');
const { locationRoleAPI, authAPI } = require('@/lib/api');
const GreekMepsPage = require('../app/europarliamentarians/page').default;

const renderComponent = async (Component, props) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(Component, props));
  });

  return { container, root };
};

describe('Location phase-2 UI', () => {
  afterEach(() => {
    jest.clearAllMocks();
    document.body.innerHTML = '';
  });

  test('announcements render severity labels with lighter cards', async () => {
    const { container, root } = await renderComponent(LocationSections, {
      sections: [
        {
          id: 1,
          type: 'announcements',
          isPublished: true,
          content: {
            items: [
              { title: 'Critical alert', priority: 5 },
              { title: 'Warning note', priority: 3 },
              { title: 'Info note', priority: 1 },
            ],
          },
        },
      ],
    });

    expect(container.textContent).toContain('Επείγον');
    expect(container.textContent).toContain('Προειδοποίηση');
    expect(container.textContent).toContain('Ενημέρωση');
    await act(async () => {
      root.unmount();
    });
  });

  test('only Greece links to the cabinet, MPs and MEPs', async () => {
    const { container, root } = await renderComponent(RepresentativeDirectories, {
      location: { type: 'country', slug: 'greece' },
    });
    expect(container.querySelector('a[href="/citizen-help/government-positions#ministers"]').textContent).toContain('Υπουργοί');
    expect(container.querySelector('a[href="/parliamentarians"]').textContent).toContain('Βουλευτές');
    expect(container.querySelector('a[href="/europarliamentarians"]').textContent).toContain('Ευρωβουλευτές');
    for (const location of [{ type: 'country', slug: 'cyprus' }, { type: 'continent', slug: 'europe' }]) {
      await act(async () => root.render(React.createElement(RepresentativeDirectories, { location })));
      expect(container.querySelector('nav')).toBeNull();
    }
    await act(async () => root.unmount());
  });

  test('only the old Greek MEP link list is replaced', () => {
    const greece = { type: 'country', slug: 'greece' };
    const list = { type: 'official_links', title: 'Ευρωβουλευτές της Ελλάδας (2024–2029)' };
    expect(isGreekMepSection(greece, list)).toBe(true);
    expect(isGreekMepSection(greece, { ...list, title: 'Visit Greece' })).toBe(false);
    expect(isGreekMepSection({ ...greece, slug: 'cyprus' }, list)).toBe(false);
  });

  test('MEPs are selected by current mandate across all directory pages', async () => {
    const mep = { key: 'mep', status: 'current', area: 'Ελλάδα', start: '2024-07-16' };
    const person = (id, roles) => ({ id, href: '/persons/' + id, name: 'Μέλος ' + id, roles });
    authAPI.getDirectory.mockResolvedValueOnce({ data: { totalPages: 2, profiles: [
      person(1, [mep]), person(2, [{ ...mep, area: 'Κύπρος' }]), person(3, [{ ...mep, status: 'former' }]),
    ] } }).mockResolvedValueOnce({ data: { totalPages: 2, profiles: [
      person(4, [{ ...mep, key: 'party_leader' }, mep]),
    ] } });
    const { container, root } = await renderComponent(GreekMepsPage, {});
    expect(authAPI.getDirectory).toHaveBeenLastCalledWith({ role: 'mep', page: 2 });
    expect([...container.querySelectorAll('li a')].map(a => a.getAttribute('href'))).toEqual(['/persons/1', '/persons/4']);
    expect(container.textContent).toContain('9 Ιουνίου 2024');
    const input = container.querySelector('input[type="search"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, 'ΜΕΛΟΣ 4');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelectorAll('li a')).toHaveLength(1);
    expect(container.querySelector('li a').textContent).toContain('Μέλος 4');
    await act(async () => root.unmount());
  });

  test('location roles render improved hierarchy and profile CTA', async () => {
    locationRoleAPI.getRoles.mockResolvedValue({
      success: true,
      roles: [
        {
          key: 'mayor',
          title: 'Δήμαρχος',
          repeatable: false,
          assignment: {
            userId: 9,
            user: {
              username: 'local-mayor',
              firstNameNative: 'Μαρία',
              lastNameNative: 'Παπαδοπούλου',
              slug: 'maria-papadopoulou',
            },
          },
        },
      ],
    });

    const { container, root } = await renderComponent(LocationRoles, { locationId: 1 });

    await act(async () => {
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Αξιωματούχοι Τοποθεσίας');
    expect(container.textContent).toContain('1 ανάθεση');
    expect(container.textContent).toContain('Δήμαρχος');
    expect(container.textContent).toContain('Προβολή προφίλ');
    expect(container.querySelector('a[href="/persons/maria-papadopoulou"]')).toBeTruthy();

    await act(async () => {
      root.unmount();
    });
  });

  test('municipal representatives show photos, then avatars or initials', async () => {
    const user = { id: 9, firstNameNative: 'Μαρία', lastNameNative: 'Παπαδοπούλου',
      photo: '/uploads/mayor.jpg', avatar: '/uploads/avatar.jpg' };
    locationRoleAPI.getRoles.mockResolvedValue({
      success: true,
      roles: [
        { key: 'mayor', assignment: { userId: 9, user } },
        { key: 'municipal_council', repeatable: true, assignments: [
          { userId: 10, user: { id: 10, username: 'alex' } },
        ] },
      ],
    });
    const { container, root } = await renderComponent(LocationRoles, { locationId: 1, municipalText: key => key });
    const portrait = () => container.querySelector('img');
    expect(portrait().getAttribute('src')).toBe(user.photo);
    expect(container.querySelector('details li [aria-hidden]').textContent).toBe('A');
    await act(async () => portrait().dispatchEvent(new Event('error')));
    expect(portrait().getAttribute('src')).toBe(user.avatar);
    await act(async () => portrait().dispatchEvent(new Event('error')));
    expect(portrait()).toBeNull();
    expect(container.querySelector('li [aria-hidden]').textContent).toBe('ΜΠ');
    await act(async () => root.unmount());
  });

  test('location roles show actionable empty state when no assignments exist', async () => {
    locationRoleAPI.getRoles.mockResolvedValue({
      success: true,
      roles: [],
    });

    const onEdit = jest.fn();
    const { container, root } = await renderComponent(LocationRoles, {
      locationId: 1,
      showEmptyState: true,
      canManageLocations: true,
      onEdit,
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Δεν έχουν οριστεί ακόμη ρόλοι');
    expect(container.textContent).toContain('Προσθήκη ρόλων');

    const button = container.querySelector('button');
    expect(button).toBeTruthy();
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onEdit).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
  });
});
