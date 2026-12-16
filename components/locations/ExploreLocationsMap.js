'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import { MapPinIcon, VideoCameraIcon, HandRaisedIcon, ArrowPathIcon, BuildingLibraryIcon, NewspaperIcon, SignalIcon, CalendarDaysIcon } from '@heroicons/react/24/outline';
import { locationAPI } from '@/lib/api/locations';
import { hasMapPoint, mapGeometryBounds, normalizeMapBoundary } from '@/lib/map-utils';
import { MAP_LAYERS, mapLayerHref } from '@/lib/map-layers';
import HomeElectoralMap from './HomeElectoralMap';
import CurrentLocation from '@/components/ui/CurrentLocation';
import { MapExplorerLayout, MapExplorerLoading, MapExplorerToolbar } from './MapExplorerLayout';

const Canvas = dynamic(() => import('./HomeMapCanvas'), { ssr: false, loading: MapExplorerLoading });
const EMPTY = [];
const ALL_PIN_BOUNDS = { north: 90, south: -90, east: 180, west: -180 };
const LAYERS = ['issues', 'polls', 'cameras', 'news', 'live', 'events'];
const ICONS = { issues: MapPinIcon, polls: HandRaisedIcon, cameras: VideoCameraIcon, parliamentarians: BuildingLibraryIcon, news: NewspaperIcon, live: SignalIcon, events: CalendarDaysIcon };
const LAYER_LINKS = { cameras: '/cameras', live: '/live' };

function areaFocus(area) {
  const bounds = mapGeometryBounds(normalizeMapBoundary(area.boundary_geojson)) || area.bounding_box;
  if (bounds) return { bounds };
  if (hasMapPoint(area)) return { lat: Number(area.lat), lng: Number(area.lng), zoom: area.type === 'municipality' ? 12 : 9 };
  return null;
}

export default function ExploreLocationsMap({ prefectures = EMPTY, homeLocationId, className, loading: initialLoading = false,
  initialLayer = 'issues', activeLayer, activeAreaId, activeDistrictId, onViewChange, showLayerControls = true, initialDistrictId = '', showMapLink = false }) {
  const t = useTranslations('homeMap');
  const format = useFormatter();
  const element = useRef(null), results = useRef(null), lastFocused = useRef(undefined);
  const [enabled, setEnabled] = useState(false);
  const [localAreaId, setRootId] = useState(null);
  const rootId = activeAreaId === undefined ? localAreaId : activeAreaId;
  const [localLayer, setLayer] = useState(initialLayer);
  const layer = activeLayer || localLayer;
  const [localDistrictId, setDistrictId] = useState(initialDistrictId);
  const districtId = activeDistrictId ?? localDistrictId;
  const [tileMode, setTileMode] = useState('light');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState({ query: '', locations: EMPTY, loading: false, error: false });
  const [viewport, setViewport] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [wholeArea, setWholeArea] = useState(false);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [focusTarget, setFocusTarget] = useState(null);
  const [viewResetKey, setViewResetKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(true);
  const pinBounds = wholeArea ? ALL_PIN_BOUNDS : bounds && bounds.north - bounds.south < 1.5 ? bounds : null;
  const detail = Boolean(pinBounds);
  const requestKey = JSON.stringify([rootId, layer, pinBounds, retry]);
  const current = data?.scope === rootId ? data : null;
  const items = data?.key === requestKey ? data.items : EMPTY;
  const areas = current?.areas || (rootId ? EMPTY : prefectures);
  const selected = items.find(item => item.id === selectedId);

  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === 'undefined') { setEnabled(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setEnabled(true); observer.disconnect(); }
    }, { rootMargin: '300px' });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (wholeArea) return;
    const timer = setTimeout(() => { setBounds(viewport); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [viewport, wholeArea]);
  useEffect(() => {
    if (!enabled || layer === 'parliamentarians') return;
    const [scope, kind, viewBounds] = JSON.parse(requestKey);
    let cancelled = false;
    setLoading(true); setError(false);
    locationAPI.getMapActivity({ locationId: scope || undefined, layer: kind, detail: String(Boolean(viewBounds)),
      ...(viewBounds || {}), page }).then(response => {
      if (!response.success) throw new Error('Map unavailable');
      if (cancelled) return;
      setData(previous => ({ ...response, scope, key: requestKey,
        items: page > 1 && previous?.key === requestKey
          ? [...new Map([...previous.items, ...response.items].map(item => [item.id, item])).values()] : response.items }));
      if (lastFocused.current !== scope) {
        lastFocused.current = scope;
        if (scope && response.location) setFocusTarget(areaFocus(response.location));
      }
    }).catch(() => { if (!cancelled) setError(true); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [enabled, layer, page, requestKey]);
  const isPolitical = layer === 'parliamentarians';
  useEffect(() => {
    if (isPolitical || !searchOpen) return;
    const term = query.trim();
    if (term.length < 2) { setSearch({ query: term, locations: EMPTY, loading: false, error: false }); return; }
    let cancelled = false;
    setSearch({ query: term, locations: EMPTY, loading: true, error: false });
    const timer = setTimeout(() => {
      locationAPI.getMapActivity({ search: term }).then(response => {
        if (!response.success) throw new Error('Search unavailable');
        if (!cancelled) setSearch({ query: term, locations: response.locations || EMPTY, loading: false, error: false });
      }).catch(() => { if (!cancelled) setSearch({ query: term, locations: EMPTY, loading: false, error: true }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, retry, isPolitical, searchOpen]);

  const updateArea = useCallback(id => {
    if (activeAreaId === undefined) setRootId(id);
    if (id !== rootId) onViewChange?.({ areaId: id });
    setWholeArea(false); setPage(1); setSelectedId(null); setHoveredId(null); setQuery(''); setSearchOpen(false);
    if (results.current) results.current.scrollTop = 0;
  }, [activeAreaId, rootId, onViewChange]);
  const chooseArea = useCallback(id => {
    updateArea(Number(id));
    setSheetOpen(true);
  }, [updateArea]);
  const selectMarker = useCallback(id => {
    if (id.startsWith('area-')) chooseArea(id.slice(5));
    else { setSelectedId(id); setSheetOpen(true); }
  }, [chooseArea]);
  useEffect(() => {
    const panel = results.current;
    const card = panel && Array.from(panel.querySelectorAll('[data-home-map-item]')).find(node => node.dataset.homeMapItem === selectedId);
    if (card) panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
  }, [selectedId]);
  const reset = () => {
    updateArea(null);
    setFocusTarget(null);
    setViewport(null);
    setBounds(null);
    lastFocused.current = null; setViewResetKey(value => value + 1);
  };
  const changeDistrict = useCallback(id => {
    if (activeDistrictId === undefined) setDistrictId(id);
    if (id !== districtId) onViewChange?.({ districtId: id });
  }, [activeDistrictId, districtId, onViewChange]);
  const mapAreas = useMemo(() => areas.map(area => ({ ...area,
    boundary_geojson: area.boundary_geojson || prefectures.find(pref => pref.id === area.id)?.boundary_geojson,
  })), [areas, prefectures]);
  const areaName = current?.location?.name_local || current?.location?.name || t(rootId ? 'selectedArea' : 'country');
  const areaHref = current?.location ? `/locations/${current.location.slug || current.location.id}` : '/locations';
  const showSearch = searchOpen && query.trim().length >= 2;
  const changeLayer = kind => {
    if (kind === layer) return;
    if (!activeLayer) setLayer(kind);
    onViewChange?.({ layer: kind });
    setWholeArea(false);
    setPage(1);
    setSelectedId(null);
    setHoveredId(null);
    setSearchOpen(false);
    if (results.current) results.current.scrollTop = 0;
  };
  const resultsReady = !loading && !error && data?.key === requestKey && Boolean(current?.location);
  const hasAreaActivity = current?.totals[layer] > 0;
  const emptyResults = resultsReady && (detail ? !items.length : !hasAreaActivity);
  const alternativeLayer = LAYERS.find(kind => kind !== layer && current?.totals[kind] > 0);
  const canWidenArea = rootId && current?.location?.type !== 'country';
  const showWiderArea = () => {
    if (current.location.parent_id) chooseArea(current.location.parent_id);
    else reset();
  };
  const showWholeArea = () => {
    setPage(1);
    setWholeArea(true);
    if (rootId) setFocusTarget(areaFocus(current.location));
    else {
      setFocusTarget(null);
      setViewResetKey(value => value + 1);
    }
  };
  const showViewport = () => {
    setBounds(viewport);
    setPage(1);
    setSelectedId(null);
    setWholeArea(false);
  };
  const layerLabel = kind => t(kind === 'parliamentarians' ? 'political' : kind);
  const layerControls = showLayerControls && <>
    <div className="border-b border-brand-border px-3 py-1.5 md:hidden">
      <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
        <span className="shrink-0">{t('layers')}</span>
        <select value={layer} onChange={event => changeLayer(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-brand-border bg-ivory/50 px-2 text-sm text-charcoal">
          {MAP_LAYERS.map(kind => <option key={kind} value={kind}>{layerLabel(kind)}</option>)}
        </select>
      </label>
    </div>
    <div className="hidden grid-cols-7 gap-1 border-b border-brand-border px-4 py-1.5 md:grid" role="group" aria-label={t('layers')}>
      {MAP_LAYERS.map(kind => {
        const Icon = ICONS[kind];
        return <button key={kind} type="button" aria-pressed={layer === kind} onClick={() => changeLayer(kind)}
          className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-1 text-center text-xs font-semibold ${layer === kind ? 'bg-charcoal text-white' : 'bg-ivory text-gray-600 hover:text-copper'}`}>
          <Icon className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden="true" />{layerLabel(kind)}
        </button>;
      })}
    </div>
  </>;
  const areaList = <ul className="space-y-2" aria-label={t('areas')}>
    {areas.map(area => <li key={area.id}><button type="button" onClick={() => chooseArea(area.id)} onMouseEnter={() => setHoveredId(`area-${area.id}`)} onMouseLeave={() => setHoveredId(null)} onFocus={() => setHoveredId(`area-${area.id}`)} onBlur={() => setHoveredId(null)} className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border p-3 text-left text-sm ${hoveredId === `area-${area.id}` ? 'border-copper bg-ivory' : 'border-brand-border hover:bg-ivory/60'}`}>
      <span className="min-w-0 break-words font-semibold text-charcoal">{area.name_local || area.name}</span>
      <span className="shrink-0 rounded-full bg-ivory px-2.5 py-1 text-xs font-semibold text-copper" aria-label={area.totals ? t('areaCount', { count: area.totals[layer], kind: t(layer) }) : t('loading')}>{area.totals ? area.totals[layer] : '…'}</span>
    </button></li>)}
  </ul>;

  return <div ref={element} className={`home-map overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm ${className || ''}`}>
    {layerControls}
    {isPolitical ? <HomeElectoralMap enabled={enabled} tileMode={tileMode} onTileModeChange={setTileMode} activeDistrictId={districtId}
      onDistrictChange={changeDistrict} sheetOpen={sheetOpen} setSheetOpen={setSheetOpen} /> : <>
      <MapExplorerToolbar label={t('search')} clearLabel={t('clearSearch')} query={query} onQueryChange={value => { setQuery(value); setSearchOpen(true); }}
        onSearchFocus={() => setSearchOpen(true)} onDismiss={() => setSearchOpen(false)} onReset={reset}
        searchResultsId={showSearch ? 'home-map-search-results' : undefined}>
      {showSearch && <div id="home-map-search-results" className="absolute inset-x-0 top-full mt-2 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-brand-border bg-white p-2 shadow-lg" aria-live="polite">
        {search.loading || search.query !== query.trim() ? <p className="p-3 text-sm text-gray-500">{t('searching')}</p> : search.error ? <p role="alert" className="p-3 text-sm text-red-700">{t('searchError')} <button type="button" onClick={() => setRetry(value => value + 1)} className="underline">{t('retry')}</button></p> : search.locations.length ? <ul>{search.locations.map(area => <li key={area.id}><button type="button" onClick={() => chooseArea(area.id)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-ivory"><span className="font-semibold">{area.name_local || area.name}</span><span className="text-xs text-gray-500">{t(`types.${area.type}`)}</span></button></li>)}</ul> : <p className="p-3 text-sm text-gray-500">{t('noAreas')}</p>}
      </div>}
      </MapExplorerToolbar>
      <MapExplorerLayout
        map={enabled ? <Canvas areas={mapAreas} items={items} location={current?.location} layer={layer} detail={detail} loading={loading || !current} selectedId={selected?.id} hoveredId={hoveredId} onMarkerClick={selectMarker} onHover={setHoveredId} onViewportChange={setViewport} focusTarget={focusTarget} viewResetKey={viewResetKey} onResetView={reset} tileMode={tileMode} label={t('mapLabel', { name: areaName })} controlLabels={{ reset: t('reset'), expand: t('expand'), close: t('close') }} /> : <MapExplorerLoading />}
        hint={t(detail ? 'pinHint' : 'zoomHint')} place={areaName} tileMode={tileMode} onTileModeChange={setTileMode}
        resultsLabel={t('results')} resultsRef={results} loading={loading || initialLoading} sheetOpen={sheetOpen} setSheetOpen={setSheetOpen}
        footer={<div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="group" aria-label={t('legend')}>
          {detail ? <span>{t('pinLegend')}</span> : <><span className="font-semibold">{t(layer)}</span>{[['#e5e7eb', '0'], ['#e9cbb9', '1–5'], ['#bc8868', '6–20'], ['#80462f', '21+']].map(([color, label]) => <span key={label} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-black/10" style={{ backgroundColor: color }} />{label}</span>)}</>}
        </div>}>
          <div className="border-b border-brand-border bg-ivory/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-copper">{t('areaPreview')}</p>
            <h3 className="mt-1 text-lg font-semibold text-charcoal">{areaName}</h3>
            <div className="my-3 grid grid-cols-3 gap-2" role="group" aria-label={t('areaLayers')} aria-busy={loading}>
              {LAYERS.map(kind => {
                const count = current?.totals[kind];
                return <button key={kind} type="button" aria-pressed={layer === kind} onClick={() => changeLayer(kind)}
                  aria-label={count == null ? t(kind) : t('areaCount', { count, kind: t(kind) })}
                  className={`rounded-lg border px-2 py-1.5 text-left hover:border-copper ${layer === kind ? 'border-copper bg-ivory' : 'border-brand-border bg-white'}`}>
                  <span className="block text-base font-semibold tabular-nums text-charcoal">{count ?? '…'}</span>
                  <span className="text-[11px] text-gray-600">{t(kind)}</span>
                </button>;
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={areaHref} className="inline-flex min-h-11 items-center rounded-lg bg-copper px-3 text-xs font-semibold text-white hover:bg-brand-hover">{t('exploreArea')} →</Link>
              {homeLocationId && <button type="button" onClick={() => chooseArea(homeLocationId)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-copper/30 px-3 text-xs font-semibold text-copper"><MapPinIcon className="h-4 w-4" aria-hidden="true" />{t('myArea')}</button>}
              <CurrentLocation key={rootId} mode="browse" onSelect={point => {
                updateArea(null);
                setFocusTarget({ ...point, zoom: 15 });
              }} />
              {LAYER_LINKS[layer] && <Link href={LAYER_LINKS[layer]} className="inline-flex min-h-11 items-center rounded-lg border border-copper/30 px-3 text-xs font-semibold text-copper hover:bg-ivory">{t(`browse.${layer}`)} →</Link>}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-gray-600">{t(layer === 'events' ? 'eventScopeHint' : 'scopeHint')}</p>
          </div>
          <div className="p-3">
            {loading && <p role="status" className="flex items-center gap-2 p-2 text-xs text-gray-500"><ArrowPathIcon className="h-4 w-4 animate-spin" />{t('loading')}</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{t('error')} <button type="button" onClick={() => setRetry(value => value + 1)} className="underline">{t('retry')}</button></p>}
            {!loading && !error && !current?.location && <p className="p-3 text-sm text-gray-500">{t('unavailable')}</p>}
            {emptyResults && <div className="mb-3 rounded-xl border border-brand-border bg-ivory/50 p-3">
              <p className="text-sm text-charcoal" role="status">{t(!hasAreaActivity ? 'emptyArea' : wholeArea ? 'emptyPins' : layer === 'events' ? 'emptyEvents' : 'empty')}</p>
              <div className="mt-1 flex flex-wrap gap-x-3">
                {hasAreaActivity && !wholeArea
                  ? <button type="button" onClick={showWholeArea} className="min-h-11 text-xs font-semibold text-copper hover:underline">{t('showWholeArea')}</button>
                  : <>
                    {alternativeLayer && <button type="button" onClick={() => changeLayer(alternativeLayer)} className="min-h-11 text-xs font-semibold text-copper hover:underline">{t('showLayer', { layer: t(alternativeLayer) })}</button>}
                    {canWidenArea && <button type="button" onClick={showWiderArea} className="min-h-11 text-xs font-semibold text-copper hover:underline">{t('widenArea')}</button>}
                  </>}
              </div>
            </div>}
            {detail ? <>
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                {resultsReady && <p className="text-xs text-gray-500" aria-live="polite">{t(wholeArea ? 'wholeAreaCount' : 'visibleCount', { count: data.pagination.total })}</p>}
                {wholeArea && <button type="button" onClick={showViewport} className="min-h-11 text-xs font-semibold text-copper hover:underline">{t('showViewport')}</button>}
              </div>
              {items.map(item => { const Icon = ICONS[item.kind]; const active = selectedId === item.id || hoveredId === item.id; return <article key={item.id} data-home-map-item={item.id} className={`mb-3 overflow-hidden rounded-xl border ${active ? 'border-copper bg-ivory/50' : 'border-brand-border'}`}>
                <button type="button" aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)} onMouseEnter={() => setHoveredId(item.id)} onMouseLeave={() => setHoveredId(null)} onFocus={() => setHoveredId(item.id)} onBlur={() => setHoveredId(null)} className="block w-full p-3 text-left">
                  <Icon className={`mb-2 h-5 w-5 ${item.kind === 'cameras' ? 'text-teal-700' : item.kind === 'polls' ? 'text-violet-700' : 'text-copper'}`} aria-hidden="true" />
                  <h4 className="break-words text-sm font-semibold text-charcoal">{item.title}</h4>
                  <p className="mt-1 text-xs text-gray-500">{item.location?.name_local || item.location?.name}</p>
                  {item.kind === 'events' && <p className="mt-1 text-xs text-gray-600"><time dateTime={item.allDay ? item.start.slice(0, 10) : item.start}>
                    {format.dateTime(new Date(item.start), item.allDay
                      ? { dateStyle: 'medium', timeZone: 'UTC' }
                      : { dateStyle: 'medium', timeStyle: 'short', timeZone: item.timezone })}
                  </time></p>}
                  {item.approximate && <p className="mt-2 text-[10px] text-gray-500">{t('areaPin')}</p>}
                  {item.kind === 'cameras' && <p className={`mt-2 text-[10px] font-semibold ${item.isWorking ? 'text-teal-700' : 'text-gray-500'}`}>{t(item.isWorking ? 'working' : 'offline')}</p>}
                </button>
                <div className="flex items-center justify-between gap-2 border-t border-brand-border px-3 py-2">
                  <a href={item.href} {...(['cameras', 'live'].includes(item.kind) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="py-1 text-xs font-semibold text-copper hover:underline" aria-label={t('openNamed', { title: item.title })}>{t(`open.${item.kind}`)} {['cameras', 'live'].includes(item.kind) ? '↗' : '→'}</a>
                  <button type="button" onClick={() => { setSelectedId(item.id); setFocusTarget({ lat: Number(item.lat), lng: Number(item.lng), zoom: 15 }); }} className="min-h-9 text-xs text-gray-600 hover:text-copper">{t('showOnMap')}</button>
                </div>
              </article>; })}
              {data?.key === requestKey && page < data.pagination.totalPages && <button type="button" disabled={loading} onClick={() => setPage(value => value + 1)} className="min-h-11 w-full rounded-lg border border-brand-border text-xs font-semibold text-copper disabled:opacity-40">{t('loadMore')}</button>}
              {areas.length > 0 && <details className="mt-3"><summary className="min-h-10 cursor-pointer text-xs font-semibold text-copper">{t('areas')}</summary>{areaList}</details>}
            </> : areaList}
          </div>
      </MapExplorerLayout>
    </>}
    {showMapLink && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border bg-ivory/40 px-4 py-4">
      <span className="text-xs text-gray-500">{t('widgetHint')}</span>
      <Link href={mapLayerHref(layer, districtId, rootId)} className="inline-flex min-h-11 items-center rounded-xl bg-charcoal px-4 text-sm font-semibold text-white hover:bg-copper">{t('openMap')} →</Link>
    </div>}
  </div>;
}
