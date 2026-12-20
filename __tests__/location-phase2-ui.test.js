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
  locationRoleAPI: {
    getRoles: jest.fn(),
  },
}));

const LocationSections = require('../components/LocationSections').default;
const { default: LocationRoles, RepresentativeDirectories } = require('../components/LocationRoles');
const { locationRoleAPI } = require('@/lib/api');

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

  test('only Greece links to the cabinet and MPs', async () => {
    const { container, root } = await renderComponent(RepresentativeDirectories, {
      location: { type: 'country', slug: 'greece' },
    });
    expect(container.querySelector('a[href="/citizen-help/government-positions#ministers"]').textContent).toContain('Υπουργοί');
    expect(container.querySelector('a[href="/parliamentarians"]').textContent).toContain('Βουλευτές');
    for (const location of [{ type: 'country', slug: 'cyprus' }, { type: 'continent', slug: 'europe' }]) {
      await act(async () => root.render(React.createElement(RepresentativeDirectories, { location })));
      expect(container.querySelector('nav')).toBeNull();
    }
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
