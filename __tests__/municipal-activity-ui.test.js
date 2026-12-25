/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next-intl', () => ({ useLocale: () => 'el', useTranslations: () => key => key }));
jest.mock('@/lib/api/suggestions', () => ({}));
jest.mock('@/hooks/useAsyncData', () => ({
  useAsyncData: () => ({
    data: {
      areas: [],
      data: [
        { id: 1, title: 'Lamp', kind: 'issue', mapIssueType: 'broken_lighting', photoUrl: '/uploads/lamp.jpg', hasResponse: true },
        { id: 2, title: 'Park', kind: 'proposal', category: 'Περιβάλλον & Ενέργεια' },
      ],
    },
  }),
}));

const MunicipalActivity = require('../components/locations/MunicipalActivity').default;

test('cards prefer photos, fall back to icons and keep responses independently linked', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(() => root.render(React.createElement(MunicipalActivity, { locationId: 1 })));
    const [report, proposal] = container.querySelectorAll('li');
    expect(proposal.textContent).toContain('Περιβάλλον & Ενέργεια');
    expect(proposal.querySelector('svg')).toBeTruthy();
    expect([...report.querySelectorAll('a')].map(link => link.getAttribute('href')))
      .toEqual(['/suggestions/1', '/suggestions/1#proposal-progress']);
    const photo = report.querySelector('img');
    expect(photo.getAttribute('src')).toBe('/uploads/lamp.jpg');
    await act(() => photo.dispatchEvent(new Event('error')));
    expect(report.querySelector('img')).toBeNull();
    expect(report.querySelector('svg')).toBeTruthy();
  } finally {
    await act(() => root.unmount());
  }
});
