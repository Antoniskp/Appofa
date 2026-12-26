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
        { id: 3, title: 'Street light', kind: 'issue', mapLat: '38.0000000', mapLng: '23.0000000' },
        { id: 4, title: 'Road', kind: 'issue', mapLat: 0, mapLng: 0, photoUrl: '/uploads/road.jpg' },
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
    const [report, proposal, mapped, road] = container.querySelectorAll('li');
    const tiles = mapped.querySelectorAll('img');
    expect(tiles).toHaveLength(4);
    expect([...tiles].map(tile => tile.src)).toContain('https://tile.openstreetmap.org/16/36955/25279.png');
    expect(mapped.querySelector('svg')).toBeTruthy();
    await act(() => tiles[0].dispatchEvent(new Event('error')));
    expect(mapped.querySelector('img')).toBeNull();
    expect(mapped.querySelector('svg')).toBeTruthy();
    const roadPhoto = road.querySelector('img');
    expect(roadPhoto.getAttribute('src')).toBe('/uploads/road.jpg');
    await act(() => roadPhoto.dispatchEvent(new Event('error')));
    expect(road.querySelector('img').src).toContain('tile.openstreetmap.org');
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
