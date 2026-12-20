/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { nearbyMunicipalities } = require('../lib/map-utils');
const CurrentLocation = require('../components/ui/CurrentLocation').default;
const { locationAPI } = require('../lib/api/locations');
const messages = require('../messages/el.json').currentLocation;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('../lib/api/locations', () => ({ locationAPI: { getMunicipalityCenters: jest.fn() } }));
const position = { coords: { latitude: 38.000003, longitude: 23.700002, accuracy: 10 } };
const town = { id: 3, name: 'Athens', name_local: 'Αθήνα', lat: '38', lng: '23.70' };
const getCurrentPosition = jest.fn();
const onSelect = jest.fn();
let container, root;
const render = (props = {}) => act(async () => root.render(React.createElement(CurrentLocation, { mode: 'pin', onSelect, ...props })));
const click = () => act(async () => container.querySelector('button').click());
beforeEach(() => {
  jest.resetAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  navigator.geolocation = { getCurrentPosition };
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete navigator.geolocation;
  delete window.isSecureContext;
});

test('only ranks three nearby centers, including numeric strings and excluding missing coordinates', () => {
  const areas = [38.03, null, 38.01, 38.02, 39].map((lat, id) => ({ id: id + 10, lat, lng: 23.7 }));
  expect(nearbyMunicipalities({ lat: 38, lng: 23.7 }, [...areas, town]).map(item => item.id)).toEqual([3, 12, 13]);
  expect(nearbyMunicipalities({ lat: 45, lng: 23.7 }, areas)).toEqual([]);
});

test('quick report requests a single fresh pin and respects a manual correction', async () => {
  jest.useFakeTimers();
  try {
    await render({ autoLocate: true });
    await act(async () => { jest.runOnlyPendingTimers(); });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
    await render({ autoLocate: true, lat: 38.1, lng: 23.8 });
    await act(async () => getCurrentPosition.mock.calls[0][0](position));
    expect(onSelect).not.toHaveBeenCalled();
  } finally { jest.useRealTimers(); }
});

test('only asks on click, ignores a late fix after a manual pin, and can retry', async () => {
  await render();
  expect(getCurrentPosition).not.toHaveBeenCalled();
  await click();
  expect(container.querySelector('button').disabled).toBe(true);
  expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
  await render({ lat: 40, lng: 25 });
  await act(async () => getCurrentPosition.mock.calls[0][0](position));
  expect(onSelect).not.toHaveBeenCalled();
  await click();
  await act(async () => getCurrentPosition.mock.calls[1][0](position));
  expect(onSelect).toHaveBeenCalledWith({ lat: 38, lng: 23.7 });
  expect(locationAPI.getMunicipalityCenters).not.toHaveBeenCalled();
});

test.each([[1, 'denied'], [2, 'unavailable'], [3, 'timeout']])('reports location error %i without changing the existing pin', async (code, key) => {
  getCurrentPosition.mockImplementation((_, fail) => fail({ code }));
  await render({ lat: 40, lng: 25 });
  await click();
  expect(container.textContent).toContain(messages[key]);
  expect(container.querySelector('button').disabled).toBe(false);
  expect(onSelect).not.toHaveBeenCalled();
});

test('explains insecure and unsupported browser contexts', async () => {
  window.isSecureContext = false;
  await render();
  await click();
  expect(container.textContent).toContain(messages.insecure);
  window.isSecureContext = true;
  delete navigator.geolocation;
  await click();
  expect(container.textContent).toContain(messages.unsupported);
  expect(onSelect).not.toHaveBeenCalled();
});

test('home area lookup sends no coordinates and only returns the chosen ID', async () => {
  getCurrentPosition.mockImplementation(found => found(position));
  locationAPI.getMunicipalityCenters.mockResolvedValue({ success: true, locations: [town] });
  await render({ mode: 'area' });
  await click();
  expect(locationAPI.getMunicipalityCenters).toHaveBeenCalledWith();
  expect(container.textContent).toContain(town.name_local);
  expect(onSelect).not.toHaveBeenCalled();
  await act(async () => container.querySelectorAll('button')[1].click());
  expect(onSelect).toHaveBeenCalledWith({ locationId: town.id });
});

test('a failed or empty area lookup leaves the manual selection intact', async () => {
  getCurrentPosition.mockImplementation(found => found(position));
  locationAPI.getMunicipalityCenters.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ success: true, locations: [] });
  await render({ mode: 'areaPin' });
  await click();
  expect(container.textContent).toContain(messages.lookupFailed);
  await click();
  expect(container.textContent).toContain(messages.noMatch);
  expect(onSelect).not.toHaveBeenCalled();
});
