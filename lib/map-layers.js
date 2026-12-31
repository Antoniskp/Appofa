import filterOptions from '@/config/mapFilters.json';
import definitions from '@/config/mapLayers.json';

export const MAP_LAYER_CONFIG = definitions;
export const MAP_LAYERS = Object.keys(definitions);
export const ACTIVITY_LAYERS = MAP_LAYERS.filter(kind => definitions[kind].mode !== 'districts');

export function supportsFilter(layers, key) {
  return layers.some(kind => definitions[kind].filters.includes(key));
}

export const ALL_PIN_BOUNDS = { north: 90, south: -90, east: 180, west: -180 };

export function mapDisplay(layers, bounds, wholeArea) {
  const local = bounds && bounds.north - bounds.south < 1.5;
  const pins = layers.filter(kind => ACTIVITY_LAYERS.includes(kind)
    && (wholeArea || local || definitions[kind].mode === 'pins'));
  const areas = layers.filter(kind => !pins.includes(kind) && ACTIVITY_LAYERS.includes(kind));
  return { pins, areas, pinBounds: pins.length ? (wholeArea ? ALL_PIN_BOUNDS : bounds || ALL_PIN_BOUNDS) : null };
}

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

export const MAP_DEFAULTS_KEY = 'appofa.map.defaults.v1';

export function mapOptions(params) {
  const layer = resolveMapLayer(params.get('layer'));
  const layers = [layer];
  if (layer !== 'parliamentarians') {
    for (const kind of (params.get('also') || '').split(',')) {
      if (ACTIVITY_LAYERS.includes(kind) && !layers.includes(kind)) layers.push(kind);
    }
  }
  const filters = {};
  for (const [key, values] of Object.entries(filterOptions)) {
    const value = params.get(key);
    if (values.includes(value) && supportsFilter(layers, key)) filters[key] = value;
  }
  return { layers, filters };
}

export function mapOptionParams(layers, filters) {
  const params = new URLSearchParams({ layer: layers[0] === 'parliamentarians' ? 'political' : layers[0] });
  if (layers.length > 1) params.set('also', layers.slice(1).join(','));
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return params;
}

export function readMapView(params) {
  const values = ['lat', 'lng', 'zoom'].map(key => params?.get(key));
  const [lat, lng, zoom] = values.map(Number);
  const valid = values.every(value => value && /^-?\d+(?:\.\d+)?$/.test(value))
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && Number.isInteger(zoom) && zoom >= 0 && zoom <= 19;
  const marker = params?.get('marker') || '';
  return {
    center: valid ? { lat, lng, zoom } : null,
    marker: /^(issue|poll|camera|news|video|event|live)-\d{1,10}([:-]\d{1,10})?$/.test(marker) ? marker : null,
    tile: params?.get('tile') === 'satellite' ? 'satellite' : 'light',
    whole: params?.get('whole') === '1',
    candidates: params?.get('people') === 'candidates',
    cycle: params?.get('cycle')?.slice(0, 100) || '',
  };
}

export function sharedMapHref({ layer, districtId, areaId, center, marker, tile, whole, candidates, cycle, layers = [layer], filters = {} }) {
  const params = new URLSearchParams(mapLayerHref(layer, districtId, areaId).split('?')[1]);
  for (const [key, value] of mapOptionParams(layers, filters)) params.set(key, value);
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

// Browser history and the Share action use the same canonical representation.
// A new area/district owns its camera. Activity changes keep the current view.
export function updatedMapHref(params, patch) {
  const previous = resolveMapLayer(params.get('layer'));
  const layer = patch.layer ?? previous;
  const switchingMode = (previous === 'parliamentarians') !== (layer === 'parliamentarians');
  const changingScope = patch.areaId !== undefined || patch.districtId !== undefined;
  const options = patch.options || (patch.layer ? { layers: [layer], filters: {} } : mapOptions(params));
  const view = readMapView(params);
  return sharedMapHref({
    ...view, ...options, layer,
    districtId: patch.districtId ?? params.get('district'),
    areaId: patch.areaId === undefined ? resolveMapArea(params.get('area')) : patch.areaId,
    center: switchingMode || changingScope ? null : view.center,
    marker: changingScope || patch.layer ? null : view.marker,
    whole: !changingScope && view.whole,
    ...patch,
  });
}
