'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import BaseMap from '@/components/map/BaseMap';
import { hasMapPoint, normalizeMapBoundary } from '@/lib/map-utils';
import { MAP_ISSUE_TYPE_COLORS } from '@/lib/constants/mapIssues';

const COUNTRY_BOUNDS = { north: 42, south: 34.7, east: 29.8, west: 19.2 };
const escape = value => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const colorForCount = count => count > 20 ? '#80462f' : count > 5 ? '#bc8868' : count > 0 ? '#e9cbb9' : '#e5e7eb';

export default function HomeMapCanvas({ areas, items, location, layer, detail, loading, selectedId, hoveredId,
  kinds = layer, layerName, onPick, point, viewRef, onMarkerClick, onHover, onViewportChange, focusTarget, viewResetKey, onResetView, tileMode, label, controlLabels }) {
  const t = useTranslations('homeMap');
  const counts = useMemo(() => {
    const active = kinds.split(',');
    return area => area.totals && active.reduce((sum, kind) => sum + (area.totals[kind] || 0), 0);
  }, [kinds]);
  const markers = useMemo(() => detail ? items.filter(item => hasMapPoint(item)).map(item => ({
    id: item.id, lat: Number(item.lat), lng: Number(item.lng), label: item.title,
    approximate: item.approximate,
    tooltip: escape(item.approximate ? item.title + ' · ' + t('areaPin') : item.title), href: item.href,
    variant: item.id === selectedId ? 'selected' : item.id === hoveredId ? 'hovered' : 'explorer',
    issueType: item.kind === 'issues' ? item.issueType || 'other' : undefined,
    markerType: item.kind === 'cameras' || item.kind === 'live' ? 'camera' : item.kind === 'polls' ? 'poll' : undefined,
    iconColor: item.kind === 'cameras' ? item.isWorking ? '#0f766e' : '#64748b'
      : item.kind === 'live' ? '#e11d48' : item.kind === 'videos' ? '#c2410c' : item.kind === 'news' ? '#2563eb'
        : item.kind === 'polls' ? '#7c3aed' : item.kind === 'events' ? '#047857'
          : MAP_ISSUE_TYPE_COLORS[item.issueType] || '#80462f',
  })) : areas.filter(area => hasMapPoint(area)).map(area => {
    const name = area.name_local || area.name;
    const count = loading ? undefined : counts(area);
    const label = count == null ? name : t('areaMarker', { name, count, kind: layerName || t(layer) });
    return {
      id: `area-${area.id}`, lat: Number(area.lat), lng: Number(area.lng), label, tooltip: escape(label), count,
      iconColor: '#80462f', variant: hoveredId === `area-${area.id}` ? 'hovered' : 'explorer',
    };
  }), [detail, items, areas, selectedId, hoveredId, layer, loading, t, counts, layerName]);
  const polygons = useMemo(() => {
    // Pin views have no area-count legend. Keep only the selected local outline.
    const layers = detail || onPick ? [] : areas.flatMap(area => {
      const geojson = normalizeMapBoundary(area.boundary_geojson);
      if (!geojson) return [];
      return [{ id: `home-area-${area.id}`, geojson,
        style: { color: '#b5a598', weight: 1,
          fillColor: loading || !area.totals ? '#cbd5e1' : colorForCount(counts(area)), fillOpacity: 0.55 },
        hoverStyle: { color: '#80462f', weight: 2.5, fillOpacity: 0.65 },
        getTooltip: () => escape(area.name_local || area.name), fitBoundsOnClick: false,
        onFeatureClick: () => onMarkerClick(`area-${area.id}`),
        onFeatureHover: feature => onHover(feature ? `area-${area.id}` : null),
      }];
    });
    if (layers.length || location?.type === 'country') return layers;
    const boundary = normalizeMapBoundary(location?.boundary_geojson);
    if (boundary) layers.push({ id: 'home-selected-boundary', geojson: boundary,
      interactive: false, style: { color: '#80462f', weight: 2, fill: false } });
    return layers;
  }, [areas, location, counts, loading, detail, onMarkerClick, onHover, onPick]);
  const draft = point ? [{ ...point, variant: 'selected', issueType: 'other', iconColor: '#80462f' }] : [];
  return <BaseMap center={[38.5, 23.8]} zoom={6} bounds={COUNTRY_BOUNDS} markers={onPick ? draft : markers} onMapClick={onPick}
    polygonLayers={polygons} highlightedLayerId={hoveredId?.startsWith('area-') ? `home-${hoveredId}` : null}
    viewRef={viewRef} scrollWheelZoom={Boolean(viewRef)} clusterMarkers={detail} clusterRadius={28} className={onPick ? 'isolate h-full w-full map-picking' : 'isolate h-full w-full'}
    onMarkerClick={onMarkerClick} onMarkerHover={onHover} onViewportChange={onViewportChange}
    focusTarget={focusTarget} viewResetKey={viewResetKey} onResetView={onResetView} tileMode={tileMode}
    ariaLabel={label} showResetControl showFullscreenControl={!onPick} controlLabels={controlLabels} />;
}
