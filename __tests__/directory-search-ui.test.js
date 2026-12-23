/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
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
}));
const { authAPI, organizationAPI } = require('@/lib/api');
const SearchPage = require('../app/search/SearchPageClient').default;
const { selectDirectoryCountry } = require('@/hooks/useDirectoryCountry');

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
