/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const messages = require('../messages/el.json');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let mockMapProps;
jest.mock('next/dynamic', () => () => function MapStub(props) {
  mockMapProps = props;
  return null;
});
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }) => React.createElement('a', { href }, children) }));
jest.mock('@/lib/api', () => ({
  locationSectionAPI: { getAllCameras: jest.fn(), updateCameraStatus: jest.fn() },
  suggestionAPI: { getMapIssues: jest.fn() },
  geoAPI: { searchAddress: jest.fn() },
}));

const { locationSectionAPI, suggestionAPI } = require('@/lib/api');
const Explorer = require('../components/locations/LocationMapExplorer').default;
const location = { id: 5, name: 'Town', lat: 38, lng: 23 };
const cameras = [
  { id: '1:0', sectionId: 1, index: 0, label: 'Harbour camera', url: 'https://camera.example/live', isWorking: true,
    sourceLocation: location, mapLocation: { lat: 38.01, lng: 23.02 }, mapLocationSource: 'camera' },
  { id: '1:1', label: 'Unmapped camera', url: 'https://camera.example/other', isWorking: false,
    sourceLocation: location, mapLocation: { lat: null, lng: null } },
];
let container, root;
const render = () => root.render(React.createElement(Explorer, { location }));
const button = text => Array.from(container.querySelectorAll('button')).find(node => node.textContent === text);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  locationSectionAPI.getAllCameras.mockResolvedValue({ success: true, cameras });
  suggestionAPI.getMapIssues.mockResolvedValue({ success: true, data: [], pagination: { total: 0 } });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  jest.useRealTimers();
});

test('proposal pins stay on the proposal panel and summary links use full participation counts', async () => {
  suggestionAPI.getMapIssues.mockResolvedValue({ success: true, pagination: { total: 1 },
    data: [{ id: 9, title: 'New park', mapLat: 38, mapLng: 23, category: 'Άλλο' }] });
  await act(async () => root.render(React.createElement(Explorer, { location,
    summaryCounts: { issues: 101, proposals: 62 }, summaryLabels: { issues: 'Issues', proposals: 'Proposals' },
  })));
  await act(async () => container.querySelector('#map-tab-proposals').click());
  await act(async () => jest.advanceTimersByTime(300));
  expect(suggestionAPI.getMapIssues).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'proposals' }));
  expect(mockMapProps.markers.find(m => m.id === 'issue-9')).toMatchObject({ issueType: 'proposal', iconColor: '#0f766e' });
  const popup = mockMapProps.markers.find(m => m.label === 'Town').popup;
  expect(popup).toContain('Issues (101)');
  expect(popup).toContain('Proposals (62)');
  expect(popup).toContain('?tab=proposals#location-content');
  await act(async () => mockMapProps.onMarkerClick('issue-9'));
  expect(container.querySelector('#map-panel-proposals a').textContent).toContain('Άνοιγμα πρότασης');
  expect(container.querySelector('select[aria-label="Κατηγορία πρότασης"]')).toBeTruthy();
});

test('area selection fits Europe and uses the configured country zoom for Cyprus', async () => {
  const bounds = { north: 71, south: 34, west: -25, east: 45 };
  const childLocations = [
    { id: 8, type: 'international', name: 'Europe', bounding_box: bounds, lat: 51, lng: 15 },
    { id: 9, type: 'country', name: 'Cyprus', map_default_zoom: 8, lat: 35.05, lng: 33.25 },
  ];
  await act(async () => { root.render(React.createElement(Explorer, { location, childLocations, panel: 'areas' })); });
  await act(async () => { button('Europe').click(); });
  expect(mockMapProps.focusTarget).toEqual({ bounds });
  await act(async () => { button('Cyprus').click(); });
  expect(mockMapProps.focusTarget).toEqual({ lat: 35.05, lng: 33.25, zoom: 8 });
});

test('camera markers select cards and unmapped cameras keep their stream links', async () => {
  await act(async () => { render(); });
  expect(container.querySelector('#map-tab-cameras').textContent).toBe(messages.mapExplorer.cameras + ' 2');
  expect(locationSectionAPI.getAllCameras).toHaveBeenCalledWith({ locationId: location.id });
  expect(mockMapProps.markers.filter(marker => marker.markerType === 'camera')).toEqual([
    expect.objectContaining({ id: 'camera-1:0', lat: 38.01, lng: 23.02, variant: 'explorer' }),
  ]);
  await act(async () => { mockMapProps.onMarkerClick('camera-1:0'); });
  expect(container.querySelector('#map-tab-cameras').getAttribute('aria-selected')).toBe('true');
  expect(container.textContent).toContain(messages.cameras.status_unavailable);
  expect(container.textContent).toContain(messages.cameras.map_unavailable);
  expect(container.textContent).toContain(messages.cameras.pin_source_exact);
  expect(container.querySelector('#map-panel-cameras a').getAttribute('href')).toBe('https://camera.example/live');
  expect(mockMapProps.markers.find(marker => marker.markerType === 'camera').variant).toBe('selected');
  expect(mockMapProps.focusTarget).toBeNull();
  await act(async () => { button(messages.mapExplorer.showOnMap).click(); });
  expect(mockMapProps.focusTarget).toEqual({ lat: 38.01, lng: 23.02, zoom: 16 });
  expect(container.querySelectorAll('#map-panel-cameras button').length).toBe(3);
});

test('camera loading failure can be retried without affecting issue loading', async () => {
  locationSectionAPI.getAllCameras.mockRejectedValueOnce(new Error('Unavailable'));
  await act(async () => { render(); });
  await act(async () => { container.querySelector('#map-tab-cameras').click(); });
  expect(container.querySelector('[role="alert"]').textContent).toContain(messages.mapExplorer.camerasError);
  await act(async () => { button(messages.mapExplorer.retry).click(); });
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain('Harbour camera');
  expect(locationSectionAPI.getAllCameras).toHaveBeenCalledTimes(2);
});

test('a failed status change keeps the camera working and lets the user retry', async () => {
  locationSectionAPI.updateCameraStatus
    .mockRejectedValueOnce(new Error('Save failed'))
    .mockResolvedValueOnce({ success: true, camera: { isWorking: false } });
  await act(async () => {
    root.render(React.createElement(Explorer, { location, panel: 'cameras', isAuthenticated: true }));
  });
  const control = container.querySelector('#map-panel-cameras [role="switch"]');
  const marker = () => mockMapProps.markers.find(item => item.id === 'camera-1:0');
  await act(async () => { control.click(); });
  expect(locationSectionAPI.updateCameraStatus).toHaveBeenCalledWith(1, 0, false);
  expect(control.getAttribute('aria-checked')).toBe('true');
  expect(marker().iconColor).toBe('#0f766e');
  expect(container.querySelector('[role="alert"]').textContent).toBe('Save failed');

  await act(async () => { control.click(); });
  expect(control.getAttribute('aria-checked')).toBe('false');
  expect(marker().iconColor).toBe('#64748b');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

test('viewport search follows pans until the whole municipality is selected again', async () => {
  const view = { north: 38.1, south: 37.9, west: 22.9, east: 23.1 };
  await act(async () => render());
  await act(async () => mockMapProps.onViewportChange(view));
  await act(async () => button(messages.mapExplorer.searchArea).click());
  await act(async () => jest.advanceTimersByTime(300));
  expect(suggestionAPI.getMapIssues).toHaveBeenLastCalledWith(expect.objectContaining(view));
  const next = { ...view, west: 24, east: 25 };
  await act(async () => mockMapProps.onViewportChange(next));
  await act(async () => jest.advanceTimersByTime(350));
  await act(async () => jest.advanceTimersByTime(250));
  expect(suggestionAPI.getMapIssues).toHaveBeenLastCalledWith(expect.objectContaining(next));
  expect(mockMapProps.markers.some(marker => marker.markerType === 'camera')).toBe(false);
  await act(async () => button(messages.mapExplorer.wholeArea + ' ×').click());
  await act(async () => jest.advanceTimersByTime(250));
  expect(suggestionAPI.getMapIssues.mock.calls.at(-1)[0]).not.toHaveProperty('west');
  expect(mockMapProps.markers.some(marker => marker.markerType === 'camera')).toBe(true);
});
