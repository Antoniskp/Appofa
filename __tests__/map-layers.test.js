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
