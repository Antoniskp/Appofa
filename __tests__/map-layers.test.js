const { resolveMapArea, resolveMapLayer, mapLayerHref } = require('../lib/map-layers');

test('map URLs support every public layer and normalize invalid query values', () => {
  for (const layer of ['cameras', 'live', 'news', 'videos', 'events', 'issues', 'polls']) expect(resolveMapLayer(layer)).toBe(layer);
  expect(resolveMapLayer('political')).toBe('parliamentarians');
  expect(resolveMapLayer(['news', 'live'])).toBe('parliamentarians');
  expect(resolveMapLayer('unknown')).toBe('parliamentarians');
  expect(mapLayerHref('parliamentarians', 'district-athens-a')).toBe('/map?layer=political&district=district-athens-a');
  expect(mapLayerHref('events')).toBe('/map?layer=events');
  expect(mapLayerHref('polls', 'district-athens-a', 42)).toBe('/map?layer=polls&district=district-athens-a&area=42');
  expect(resolveMapArea('42')).toBe(42);
  for (const value of ['0', '-1', '1e2', '9007199254740992', ['42'], undefined]) expect(resolveMapArea(value)).toBeNull();
});

test('shared map links preserve the camera and layer-specific selection', () => {
  const { readMapView, sharedMapHref } = require('../lib/map-layers');
  const center = { lat: 38.123456, lng: 23.75, zoom: 15 };
  const parse = options => readMapView(new URL(sharedMapHref(options), 'https://example.test').searchParams);
  expect(parse({ center, layer: 'cameras', tile: 'satellite', marker: 'camera-12:0', whole: true }))
    .toMatchObject({ center, tile: 'satellite', marker: 'camera-12:0', whole: true });
  expect(parse({ center, layer: 'parliamentarians', candidates: true, cycle: '2027' }))
    .toMatchObject({ center, candidates: true, cycle: '2027' });
  for (const value of ['lat=100&lng=0&zoom=3', 'lat=0&zoom=3', 'lat=0&lng=0&zoom=99', 'lat=&lng=0&zoom=4']) {
    expect(readMapView(new URLSearchParams(value + '&marker=invalid&tile=unknown')))
      .toMatchObject({ center: null, marker: null, tile: 'light' });
  }
});

test('combined layers round-trip with relevant filters and ignore unavailable options', () => {
  const { mapOptions, sharedMapHref } = require('../lib/map-layers');
  const options = { layers: ['issues', 'cameras'], filters: { issueType: 'trash', camera: 'working' } };
  const shared = new URL(sharedMapHref({ layer: 'issues', ...options }), 'https://example.test');
  expect(mapOptions(shared.searchParams)).toEqual(options);
  expect(mapOptions(new URLSearchParams('layer=issues&also=political,issues,invalid&camera=working&days=-1')))
    .toEqual({ layers: ['issues'], filters: {} });
  expect(mapOptions(new URLSearchParams('layer=political&also=issues&issueType=trash')))
    .toEqual({ layers: ['parliamentarians'], filters: {} });
});

test('each layer keeps its own visibility at wide zoom, independent of order', () => {
  const { mapDisplay, ALL_PIN_BOUNDS } = require('../lib/map-layers');
  const bounds = { north: 42, south: 35, east: 30, west: 19 };
  for (const layers of [['issues', 'cameras'], ['cameras', 'issues']]) {
    expect(mapDisplay(layers, bounds, false)).toEqual({ pins: ['cameras'], areas: ['issues'], pinBounds: bounds });
    expect(mapDisplay(layers, { ...bounds, south: 41 }, false).pins).toEqual(layers);
    expect(mapDisplay(layers, bounds, true)).toEqual({ pins: layers, areas: [], pinBounds: ALL_PIN_BOUNDS });
  }
  expect(mapDisplay(['live', 'events', 'polls'], bounds, false).pins).toEqual(['live']);
});

test('URL updates keep compatible view state and clear obsolete selections', () => {
  const { updatedMapHref, readMapView, mapOptions } = require('../lib/map-layers');
  const params = new URLSearchParams('layer=cameras&also=news&camera=working&area=42&lat=38&lng=23&zoom=14&whole=1&marker=camera-1:0');
  const update = patch => new URL(updatedMapHref(params, patch), 'https://example.test').searchParams;
  const satellite = update({ tile: 'satellite' });
  expect(readMapView(satellite)).toMatchObject({ center: { lat: 38, lng: 23, zoom: 14 }, tile: 'satellite', marker: 'camera-1:0', whole: true });
  expect(mapOptions(satellite)).toEqual(mapOptions(params));
  expect(readMapView(update({ layer: 'issues' }))).toMatchObject({ center: { zoom: 14 }, marker: null, whole: true });
  expect(readMapView(update({ areaId: 7 }))).toMatchObject({ center: null, marker: null, whole: false });
  expect(update({ layer: 'parliamentarians' }).has('whole')).toBe(false);
  const political = new URLSearchParams('layer=political&people=candidates&cycle=2027');
  expect(updatedMapHref(political, { districtId: 'district-arta' })).toBe('/map?layer=political&district=district-arta&people=candidates&cycle=2027');
});
