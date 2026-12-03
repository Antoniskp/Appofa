export const MAP_LAYERS = ['parliamentarians', 'cameras', 'live', 'news', 'events', 'issues', 'polls'];

export function resolveMapLayer(value) {
  if (value === 'political') return 'parliamentarians';
  return MAP_LAYERS.includes(value) ? value : 'parliamentarians';
}

export function resolveMapArea(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function mapLayerHref(layer, districtId = '', areaId = null) {
  const params = new URLSearchParams({ layer: layer === 'parliamentarians' ? 'political' : layer });
  if (districtId) params.set('district', districtId);
  if (areaId) params.set('area', String(areaId));
  return `/map?${params}`;
}
