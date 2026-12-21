/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global HTMLElement, document, window, KeyboardEvent */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const BaseMap = require('../components/map/BaseMap').default;
const HomeMapCanvas = require('../components/locations/HomeMapCanvas').default;
const L = require('leaflet');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

beforeEach(() => {
  jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640);
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(360);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

test('activity map preserves paths on hover and only outlines a selected area in pin mode', async () => {
  const svg = L.Browser.svg;
  L.Browser.svg = true;
  const tiles = jest.spyOn(L, 'tileLayer');
  const boundary = { type: 'Polygon', coordinates: [[[23, 38], [24, 38], [24, 39], [23, 38]]] };
  const area = { id: 2, name: 'Attica', type: 'prefecture', boundary_geojson: boundary };
  const props = { areas: [area], location: { type: 'country', boundary_geojson: boundary }, layer: 'issues', items: [] };
  const draw = async changes => act(async () => root.render(React.createElement(HomeMapCanvas, { ...props, ...changes })));
  const paths = () => container.querySelectorAll('.leaflet-overlay-pane path');
  try {
    await draw({});
    expect(tiles).toHaveBeenCalledTimes(1);
    expect(paths()).toHaveLength(1);
    const path = paths()[0];
    await draw({ hoveredId: 'area-2' });
    expect(paths()[0]).toBe(path);
    expect(path.getAttribute('stroke-width')).toBe('2.5');
    await draw({});
    expect(path.getAttribute('stroke-width')).toBe('1');
    await draw({ detail: true });
    expect(paths()).toHaveLength(0);
    await draw({ detail: true, location: area, tileMode: 'satellite' });
    expect(tiles).toHaveBeenCalledTimes(2);
    expect(paths()).toHaveLength(1);
    expect(paths()[0].getAttribute('fill')).toBe('none');
  } finally {
    L.Browser.svg = svg;
  }
});

test('keeps Leaflet container classes and the basemap when expanding and closing repeatedly', async () => {
  // Use real Leaflet: it adds classes that React must preserve during toggles.
  await act(async () => root.render(React.createElement(BaseMap, {
    center: [38.5, 23.8], zoom: 6, showFullscreenControl: true,
  })));
  const map = container.querySelector('[role="region"]');
  const leafletClasses = [...map.classList].filter(name => name.startsWith('leaflet-'));
  const tiles = map.querySelector('.leaflet-tile-pane');
  expect(leafletClasses).toContain('leaflet-container');
  expect(tiles.querySelectorAll('img.leaflet-tile').length).toBeGreaterThan(0);

  const toggle = container.querySelector('button');
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect([...map.classList]).toEqual(expect.arrayContaining(leafletClasses));
    expect(map.querySelector('.leaflet-tile-pane')).toBe(tiles);

    await act(async () => {
      if (cycle === 0) toggle.click();
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[role="region"]')).toBe(map);
    expect([...map.classList]).toEqual(expect.arrayContaining(leafletClasses));
    expect(map.querySelector('.leaflet-tile-pane')).toBe(tiles);
    expect(tiles.querySelectorAll('img.leaflet-tile').length).toBeGreaterThan(0);
  }
});

test('coincident pins offer every item without zooming, including previously selected pins', async () => {
  const select = jest.fn();
  const markers = Array.from({ length: 10 }, (_, index) => ({
    id: 'issue-' + index, label: 'Report ' + index, lat: 38, lng: 23, variant: index === 1 ? 'selected' : 'explorer',
  }));
  await act(async () => root.render(React.createElement(BaseMap, {
    center: [38, 23], zoom: 12, clusterMarkers: true, markers, onMarkerClick: select,
  })));
  const cluster = container.querySelector('.leaflet-marker-icon');
  await act(async () => cluster.click());
  const options = container.querySelectorAll('.leaflet-popup button');
  expect(options).toHaveLength(10);
  await act(async () => options[9].click());
  expect(select).toHaveBeenCalledWith('issue-9');
});
