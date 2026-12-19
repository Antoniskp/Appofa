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

export function readMapView(params) {
  const values = ['lat', 'lng', 'zoom'].map(key => params?.get(key));
  const [lat, lng, zoom] = values.map(Number);
  const valid = values.every(value => value && /^-?\d+(?:\.\d+)?$/.test(value))
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && Number.isInteger(zoom) && zoom >= 0 && zoom <= 19;
  const marker = params?.get('marker') || '';
  return {
    center: valid ? { lat, lng, zoom } : null,
    marker: /^(issue|poll|camera|news|event|live)-\d{1,10}([:-]\d{1,10})?$/.test(marker) ? marker : null,
    tile: params?.get('tile') === 'satellite' ? 'satellite' : 'light',
    whole: params?.get('whole') === '1',
    candidates: params?.get('people') === 'candidates',
    cycle: params?.get('cycle')?.slice(0, 100) || '',
  };
}

export function sharedMapHref({ layer, districtId, areaId, center, marker, tile, whole, candidates, cycle }) {
  const params = new URLSearchParams(mapLayerHref(layer, districtId, areaId).split('?')[1]);
  if (center) {
    params.set('lat', center.lat.toFixed(6));
    params.set('lng', center.lng.toFixed(6));
    params.set('zoom', String(center.zoom));
  }
  if (tile === 'satellite') params.set('tile', tile);
  if (layer === 'parliamentarians') {
    if (candidates) params.set('people', 'candidates');
    if (candidates && cycle) params.set('cycle', cycle);
  } else {
    if (marker) params.set('marker', marker);
    if (whole) params.set('whole', '1');
  }
  return '/map?' + params;
}
