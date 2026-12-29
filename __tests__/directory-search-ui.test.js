/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLDialogElement, HTMLInputElement */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/form', () => 'form');
jest.mock('next/link', () => 'a');
jest.mock('next-intl', () => ({ useTranslations: () => key => key }));
jest.mock('@/components/ui/LocationSelector', () => () => null);
jest.mock('@/lib/api', () => ({
  authAPI: { getDirectory: jest.fn() },
  organizationAPI: { getAll: jest.fn() },
  locationAPI: { getAll: jest.fn() },
  articleAPI: { getAll: async () => ({ data: { articles: [] } }) },
  pollAPI: { getAll: async () => ({ data: [] }) },
  suggestionAPI: { getAll: async () => ({ data: [] }) },
  civicQuestionAPI: { getAll: async () => ({ data: [] }) },
}));
const { authAPI, organizationAPI, locationAPI } = require('@/lib/api');
const SearchPage = require('../app/search/SearchPageClient').default;
const { SearchDialog } = require('../app/search/SearchPageClient');
const { selectDirectoryCountry } = require('@/hooks/useDirectoryCountry');

test('dialog searches after typing, submits immediately and pages without navigating', async () => {
  jest.useFakeTimers();
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  authAPI.getDirectory.mockClear().mockResolvedValue({
    data: { profiles: [{ id: 1, name: 'Example', href: '/persons/example' }], totalPages: 2 },
  });
  const changeQuery = value => {
    const input = container.querySelector('input[type="search"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  try {
    await act(async () => root.render(React.createElement(SearchDialog)));
    expect(document.activeElement.type).toBe('search');
    const type = container.querySelector('select');
    await act(async () => {
      type.value = 'people';
      type.dispatchEvent(new Event('change', { bubbles: true }));
      changeQuery('sample');
    });
    expect(authAPI.getDirectory).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(400));
    expect(authAPI.getDirectory).toHaveBeenCalledWith(expect.objectContaining({ search: 'sample', page: 1 }));
    await act(async () => container.querySelector('nav button').click());
    expect(authAPI.getDirectory).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    await act(async () => changeQuery('updated'));
    expect(container.querySelector('li')).toBeNull();
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    await act(async () => container.querySelector('form').dispatchEvent(submit));
    expect(submit.defaultPrevented).toBe(true);
    expect(authAPI.getDirectory).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'updated', page: 1 }));
    expect(container.querySelector('li a').getAttribute('href')).toBe('/persons/example');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    HTMLDialogElement.prototype.showModal = showModal;
    jest.useRealTimers();
  }
});

test('location matches link to public pages and paginate within the selected parent', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  authAPI.getDirectory.mockResolvedValue({ data: { profiles: [] } });
  organizationAPI.getAll.mockResolvedValue({ organizations: [] });
  locationAPI.getAll.mockResolvedValue({
    locations: [{ id: 8, slug: 'athens', name: 'Athens', name_local: 'Αθήνα', parent: { name: 'Attica' } }],
    pagination: { total: 14 },
  });
  const render = params => act(async () => root.render(React.createElement(SearchPage, { params })));
  try {
    await render({ q: 'Athens' });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('li a').getAttribute('href')).toBe('/locations/athens');
    expect(container.querySelector('li').textContent).toContain('Αθήνα · Attica');
    expect(container.querySelector('section a').getAttribute('href')).toContain('type=locations');
    await render({ q: 'Αθήνα', type: 'locations', locationId: '4', page: '2' });
    expect(locationAPI.getAll).toHaveBeenLastCalledWith({
      view: 'picker', search: 'Αθήνα', parent_id: 4, limit: 12, offset: 12,
    });
    expect(container.querySelector('nav a').getAttribute('href')).toContain('locationId=4');
  } finally {
    await act(async () => root.unmount());
  }
});

test('changing countries refetches search results and preserves public profile URLs', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  authAPI.getDirectory.mockImplementation(async ({ countryCode }) => ({
    data: { profiles: [{ id: 1, name: countryCode, href: '/persons/' + countryCode }] },
  }));
  organizationAPI.getAll.mockResolvedValue({ organizations: [{ id: 2, name: 'Example', slug: 'example' }] });
  const render = type => act(async () => root.render(React.createElement(SearchPage, { params: { q: 'sample', type } })));
  try {
    await render('people');
    expect(container.querySelector('li a').getAttribute('href')).toBe('/persons/GR');
    await act(async () => selectDirectoryCountry('CY'));
    expect(container.querySelector('li a').getAttribute('href')).toBe('/persons/CY');
    await render('parties');
    expect(organizationAPI.getAll).toHaveBeenCalledWith(expect.objectContaining({
      countryCode: 'CY', search: 'sample', type: 'party', publicOnly: true,
    }));
    expect(container.querySelector('li a').getAttribute('href')).toBe('/organizations/example');
  } finally {
    await act(async () => root.unmount());
    document.cookie = 'appofa_directory_country=; Max-Age=0; Path=/';
  }
});
