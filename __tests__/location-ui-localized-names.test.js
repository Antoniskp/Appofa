/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

jest.mock('next/link', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ href, children, prefetch: _prefetch, ...props }) => React.createElement('a', { href, ...props }, children),
  };
});

jest.mock('@/components/ui/Badge', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ children }) => React.createElement('span', null, children),
  };
});

jest.mock('@/components/LocationSections', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: () => React.createElement('div', null),
  };
});

const LocationHeader = require('../components/locations/LocationHeader').default;
const MunicipalNav = require('../components/locations/MunicipalNav').default;
const { LocationOverview } = require('../components/locations/MunicipalNav');
const MunicipalPeople = require('../components/locations/LocationPeople').default;
const { MunicipalResources } = require('../components/locations/MunicipalOverview');
const LocationContributionPrompt = require('../components/locations/LocationContributionPrompt').default;
const LocationBreadcrumb = require('../components/locations/LocationBreadcrumb').default;
const { default: LocationNavigation, splitLocationChildren } = require('../components/locations/LocationNavigation');

const renderComponent = async (Component, props) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(Component, props));
  });

  return { container, root };
};

describe('Location UI localized names', () => {
  afterEach(async () => {
    document.body.innerHTML = '';
  });

  test.each([true, false])('overview links and counts for municipality=%s', async isMunicipality => {
    const council = isMunicipality ? 'Δημοτικό συμβούλιο' : 'Θέματα Βουλής';
    const { container, root } = await renderComponent(LocationOverview, {
      isMunicipality, labels: { council, issues: 'Προβλήματα', proposals: 'Προτάσεις', polls: 'Ψηφοφορίες' },
      counts: { projects: 48, council: 13, issues: 0, proposals: 2, polls: null },
    });
    const links = [...container.querySelectorAll('a')];
    expect(container.textContent).toContain(isMunicipality ? 'Δες τι συζητά' : 'Παρακολούθησε έργα');
    expect(links.map(a => a.querySelector('strong').textContent)).toEqual(['48', '13', '0', '2', '—']);
    expect(links[0].hash).toBe('#location-projects');
    expect(links[1].textContent).toContain(council);
    const target = document.createElement('div');
    target.id = 'location-content';
    target.scrollIntoView = jest.fn();
    document.body.appendChild(target);
    for (const [index, tab] of ['council', 'issues', 'proposals', 'polls'].entries()) {
      links[index + 1].click();
      expect(window.location.search + window.location.hash).toBe('?tab=' + tab + '#location-content');
    }
    expect(target.scrollIntoView).toHaveBeenCalledTimes(4);
    window.history.replaceState(null, '', '/');
    await act(async () => root.unmount());
  });

  test('keeps the local name and one location-aware proposal action in the header', async () => {
    const onEdit = jest.fn();
    const { container, root } = await renderComponent(LocationHeader, {
      location: { id: 101, slug: 'athens', name: 'Athens', name_local: 'Αθήνα', type: 'municipality', population: 1000 },
      imageError: false, setImageError: jest.fn(), canManageLocations: () => true, onEdit,
    });
    expect(container.querySelector('h1').textContent).toBe('Αθήνα');
    expect(container.textContent).toContain('Δήμος');
    expect(container.querySelectorAll('a[href^="/suggestions/new"]')).toHaveLength(1);
    expect(container.querySelector('a[href="/suggestions/new?locationId=101"]')).toBeTruthy();
    expect(container.querySelector('a[href$="/improve"], a[href^="/creators"]')).toBeNull();
    expect(container.querySelector('h1').parentElement.querySelector('button[aria-label="Κοινοποίηση"] svg')).toBeTruthy();
    await act(async () => container.querySelector('button[aria-label="Επεξεργασία τοποθεσίας"]').click());
    expect(onEdit).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  test('offers page improvements alongside local contributions', async () => {
    const { container, root } = await renderComponent(LocationContributionPrompt, {
      location: { id: 101, slug: 'athens', name: 'Αθήνα' },
    });
    expect(container.querySelector('a[href="/locations/athens/improve"]').textContent).toBe('Βελτίωσε αυτή τη σελίδα');
    await act(async () => root.unmount());
  });

  test('groups services, council and representatives under one municipal shortcut', async () => {
    const originalObserver = globalThis.ResizeObserver;
    let resize;
    globalThis.ResizeObserver = class {
      constructor(callback) { resize = callback; }
      observe() {}
      disconnect() {}
    };
    const section = document.createElement('section');
    section.id = 'location-contacts';
    section.getBoundingClientRect = () => ({ top: -100, height: 900 });
    document.body.appendChild(section);
    try {
      const { container, root } = await renderComponent(MunicipalNav, {
        counts: { updates: 6 }, hasMap: true, labels: { polls: 'Ψηφοφορίες', news: 'Ειδήσεις', events: 'Εκδηλώσεις' },
      });
      const nav = container.querySelector('nav');
      const toggle = nav.querySelector('button');
      const menu = nav.querySelector('#municipal-more');
      const setWidth = width => act(async () => resize([{ target: nav, contentRect: { width } }]));
      await setWidth(300);
      expect(toggle.textContent).toContain('Ο Δήμος');
      expect(menu.hidden).toBe(true);
      await act(async () => toggle.click());
      expect(menu.hidden).toBe(false);
      expect(menu.querySelectorAll('a')).toHaveLength(10);
      expect(nav.querySelectorAll('a')).toHaveLength(10);
      expect(menu.querySelector('a[href="#location-updates"]').textContent).toContain('6');
      await act(async () => toggle.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      expect(menu.hidden).toBe(true);
      expect(document.activeElement).toBe(toggle);
      await setWidth(1100);
      expect(menu.querySelectorAll('a')).toHaveLength(3);
      const links = container.querySelectorAll('a[href="#location-contacts"], a[href="#location-roles"], a[href="#location-questions"]');
      expect(links).toHaveLength(1);
      expect(links[0].textContent).toBe('Ο Δήμος');
      expect(links[0].getAttribute('aria-current')).toBe('location');
      expect(links[0].closest('[hidden]')).toBeNull();
      const people = container.querySelectorAll('#municipal-more a[href="#location-people"]');
      expect(people).toHaveLength(1);
      expect(people[0].textContent).toBe('Πρόσωπα');
      const info = container.querySelectorAll('a[href="#location-local-info"]');
      expect(info).toHaveLength(1);
      expect(info[0].textContent).toBe('Πληροφορίες');
      expect(info[0].closest('[hidden]')).toBeNull();
      expect(container.querySelector('a[href="#location-organizations"]')).toBeNull();
      await act(async () => root.unmount());
    } finally {
      globalThis.ResizeObserver = originalObserver;
    }
  });

  test('groups private people lists and opens the requested profile list for legacy tabs', async () => {
    const entities = {
      usersCount: 6, users: [], unclaimedCount: 18,
      unclaimed: [{ id: 1, firstNameNative: 'Άννα', slug: 'anna', claimStatus: 'unclaimed' }],
    };
    const { container, root } = await renderComponent(MunicipalPeople, { entities, isAuthenticated: false });
    expect([...container.querySelectorAll('summary')].map(node => node.textContent)).toEqual([
      'Μέλη της κοινότητας (6)', 'Αδιεκδίκητα προφίλ (18)',
    ]);
    expect(container.querySelector('details[open]')).toBeNull();
    expect(container.textContent).not.toContain('Άννα');
    expect(container.querySelectorAll('a[href="/register"]')).toHaveLength(2);
    await act(async () => root.render(React.createElement(MunicipalPeople, {
      entities, isAuthenticated: true, activeTab: 'unclaimed',
    })));
    expect(container.querySelectorAll('details[open]')).toHaveLength(1);
    expect(container.querySelector('details[open] a[href="/persons/anna"]').textContent).toBe('Άννα');
    await act(async () => root.unmount());
  });

  test('groups municipal resources, counts entries and reveals linked groups', async () => {
    const { container, root } = await renderComponent(MunicipalResources, {
      overview: { data: { organizations: [{ name: 'Δήμος', slug: 'dimos' }], organizationCount: 1 } },
      contacts: [],
      documents: [{ content: { links: [{}, {}] } }, { content: { links: [{}] } }],
      cameras: [{ content: { webcams: [{}, {}] } }],
      cameraMapHref: '?map=cameras#location-map',
      children: 'Ιθάκη',
    });
    expect([...container.querySelectorAll('summary')].map(node => node.textContent)).toEqual([
      'Τοπικοί φορείς (1)', 'Υπηρεσίες και επικοινωνία', 'Επίσημοι σύνδεσμοι και έγγραφα (3)',
      'Τοπικές κάμερες (2)', 'Στοιχεία περιοχής',
    ]);
    expect(container.querySelectorAll('details[open]')).toHaveLength(1);
    expect(container.querySelector('#location-organizations').open).toBe(true);
    expect(container.querySelector('#location-cameras a').getAttribute('href')).toBe('?map=cameras#location-map');
    window.history.replaceState(null, '', '#location-cameras');
    window.dispatchEvent(new Event('hashchange'));
    expect(container.querySelector('#location-cameras').open).toBe(true);
    window.history.replaceState(null, '', '/');
    await act(async () => root.unmount());
  });

  test('renders breadcrumbs with local-name preference and fallback to name', async () => {
    const { container, root } = await renderComponent(LocationBreadcrumb, {
      homeBreadcrumb: [
        { id: 10, slug: 'greece', name: 'Greece', name_local: 'Ελλάδα' },
      ],
      breadcrumb: [
        { id: 1, slug: 'attica', name: 'Attica', name_local: 'Αττική' },
        { id: 2, slug: 'athens', name: 'Athens', name_local: 'Αθήνα' },
      ],
    });

    expect(container.textContent).toContain('Ελλάδα');
    expect(container.textContent).toContain('Αττική');
    expect(container.textContent).toContain('Αθήνα');
    expect(container.querySelector('[aria-current="page"]').textContent).toBe('Αθήνα');
    expect(container.querySelector('a[href="/locations/greece"]').textContent).toContain('Η περιοχή μου');
    expect(container.textContent).not.toContain('Greece');
    expect(container.textContent).not.toContain('Attica');
    expect(container.textContent).not.toContain('Athens');

    await act(async () => {
      root.unmount();
    });
  });

  test('ends the breadcrumb at the viewed ancestor and marks the home separately', async () => {
    const country = { id: 1, slug: 'greece', name_local: 'Ελλάδα' };
    const home = { id: 2, slug: 'ithaki', name_local: 'Ιθάκη' };
    const { container, root } = await renderComponent(LocationBreadcrumb, { breadcrumb: [country], homeBreadcrumb: [country, home] });
    expect(container.querySelector('nav').textContent).toBe('Ελλάδα');
    expect(container.querySelector('a[href="/locations/ithaki"]').textContent).toContain('Η περιοχή μου');
    await act(async () => root.unmount());
  });

  test('shares the open section and attributes the preliminary population figure', async () => {
    const url = '/locations/greece?tab=polls&scope=1#location-content';
    window.history.replaceState({}, '', url);
    const share = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    try {
      const { container, root } = await renderComponent(LocationHeader, {
        location: { id: 1, type: 'country', code: 'GR', name: 'Ελλάδα', population: 10432481 },
        imageError: false, canManageLocations: () => false,
      });
      await act(async () => container.querySelector('button[aria-label="Κοινοποίηση"]').click());
      expect(share).toHaveBeenCalledWith({ title: 'Ελλάδα', url: window.location.href });
      expect(container.querySelector('a[href*="statistics.gr"]').textContent).toContain('2021 (προσωρινά στοιχεία)');
      await act(async () => root.unmount());
    } finally {
      delete navigator.share;
      window.history.replaceState({}, '', '/');
    }
  });

  test('switches between searchable location groups and restores focus on Escape', async () => {
    const onOpenMap = jest.fn();
    const { container, root } = await renderComponent(LocationNavigation, {
      parent: { id: 1, name: 'Greece', name_local: 'Ελλάδα' },
      siblings: [{ id: 4, name: 'Thessaly', type: 'prefecture' }],
      areas: [
        { id: 5, slug: 'athens', name: 'Athens', name_local: 'Αθήνα', type: 'municipality' },
        { id: 6, name: 'Piraeus', type: 'municipality' },
      ],
      hasMap: true, onOpenMap,
    });
    expect(container.querySelector('a[href="/locations/1"]').textContent).toBe('Ελλάδα');
    const [siblings, areas, map] = container.querySelectorAll('button');
    expect(areas.textContent).toContain('Δήμοι (2)');
    await act(async () => areas.click());
    const input = container.querySelector('input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'αθηνα');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(container.querySelector('a[href="/locations/athens"]').textContent).toBe('Αθήνα');
    expect(container.textContent).not.toContain('Piraeus');
    await act(async () => siblings.click());
    expect(container.querySelector('input').value).toBe('');
    expect(container.textContent).toContain('Thessaly');
    await act(async () => container.querySelector('input').dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.activeElement).toBe(siblings);
    expect(container.querySelector('input')).toBeNull();
    await act(async () => map.click());
    expect(onOpenMap).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  test('separates electoral districts from municipal lists, counts and map areas', async () => {
    const district = { id: 2, name: 'Α΄ Αθηνών', type: 'electoral_district' };
    const city = { id: 3, name: 'Αθήνα', type: 'municipality' };
    const { areas, districts, mapChildren } = splitLocationChildren([district, city]);
    expect(mapChildren).toEqual([city]);
    expect(splitLocationChildren([district]).mapChildren).toEqual([district]);
    const { container, root } = await renderComponent(LocationNavigation, { siblings: [], areas, districts });
    const [cities, elections] = container.querySelectorAll('button');
    expect(cities.textContent).toContain('Δήμοι (1)');
    expect(elections.textContent).toContain('Εκλογικές περιφέρειες (1)');
    await act(async () => cities.click());
    expect(container.querySelector('ul').textContent).toBe(city.name);
    await act(async () => elections.click());
    expect(container.querySelector('ul').textContent).toBe(district.name);
    await act(async () => root.unmount());
  });

  test('keeps peer navigation on leaf pages without a map', async () => {
    const { container, root } = await renderComponent(LocationNavigation, {
      siblings: [{ id: 4, name: 'Athens', type: 'municipality' }], areas: [],
    });
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.textContent).toContain('Άλλοι δήμοι');
    await act(async () => root.unmount());
  });

  test('shows breadcrumb fallback name when local name is missing', async () => {
    const { container, root } = await renderComponent(LocationBreadcrumb, {
      homeBreadcrumb: [],
      breadcrumb: [
        { id: 1, slug: 'thessaly', name: 'Thessaly' },
        { id: 2, slug: 'larisa', name: 'Larisa', name_local: 'Λάρισα' },
      ],
    });

    expect(container.textContent).toContain('Thessaly');
    expect(container.textContent).toContain('Λάρισα');

    await act(async () => {
      root.unmount();
    });
  });
});
