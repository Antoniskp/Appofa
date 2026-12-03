const { resolveMapArea, resolveMapLayer, mapLayerHref } = require('../lib/map-layers');

test('map URLs support every public layer and normalize invalid query values', () => {
  for (const layer of ['cameras', 'live', 'news', 'events', 'issues', 'polls']) expect(resolveMapLayer(layer)).toBe(layer);
  expect(resolveMapLayer('political')).toBe('parliamentarians');
  expect(resolveMapLayer(['news', 'live'])).toBe('parliamentarians');
  expect(resolveMapLayer('unknown')).toBe('parliamentarians');
  expect(mapLayerHref('parliamentarians', 'district-athens-a')).toBe('/map?layer=political&district=district-athens-a');
  expect(mapLayerHref('events')).toBe('/map?layer=events');
  expect(mapLayerHref('polls', 'district-athens-a', 42)).toBe('/map?layer=polls&district=district-athens-a&area=42');
  expect(resolveMapArea('42')).toBe(42);
  for (const value of ['0', '-1', '1e2', '9007199254740992', ['42'], undefined]) expect(resolveMapArea(value)).toBeNull();
});
