'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import ExploreLocationsMap from '@/components/locations/ExploreLocationsMap';
import { MAP_DEFAULTS_KEY, mapOptions, mapOptionParams, mapLayerHref, readMapView, resolveMapArea, resolveMapLayer } from '@/lib/map-layers';

function updateMapUrl({ layer, districtId, areaId, options, tile }) {
  const current = new URLSearchParams(window.location.search);
  const href = mapLayerHref(layer ?? resolveMapLayer(current.get('layer')),
    districtId ?? current.get('district') ?? '', areaId === undefined ? resolveMapArea(current.get('area')) : areaId);
  const url = new URL(href, window.location.origin);
  const next = options || (layer ? { layers: [layer], filters: {} } : mapOptions(current));
  for (const [key, value] of mapOptionParams(next.layers, next.filters)) url.searchParams.set(key, value);
  if (tile === 'satellite') url.searchParams.set('tile', tile);
  window.history.replaceState(null, '', url.pathname + url.search);
}

export default function MapPageClient({ layer, areaId, districtId }) {
  const t = useTranslations('homeMap');
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [initialView, setInitialView] = useState(() => searchParams?.size ? readMapView(searchParams) : null);
  useEffect(() => {
    if (initialView) return;
    let params = new URLSearchParams(window.location.search);
    if (!params.size) {
      try {
        const saved = new URLSearchParams(localStorage.getItem(MAP_DEFAULTS_KEY) || '');
        if (saved.has('layer')) {
          const { layers, filters } = mapOptions(saved);
          params = mapOptionParams(layers, filters);
          if (saved.get('tile') === 'satellite') params.set('tile', 'satellite');
          window.history.replaceState(null, '', '/map?' + params);
        }
      } catch { /* Storage can be disabled. */ }
    }
    setInitialView(readMapView(params));
  }, [initialView]);
  const region = useRef(null);
  useEffect(() => {
    const node = region.current;
    const measure = () => {
      const top = node.getBoundingClientRect().top + window.scrollY;
      const bottom = parseFloat(getComputedStyle(node.closest('main') || node).paddingBottom) || 0;
      node.style.setProperty('--map-chrome', (top + bottom) + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  return <section ref={region} aria-label={t('pageTitle')} className="min-h-[440px] h-[calc(100dvh-var(--map-chrome,8rem))]">
      <h1 className="sr-only">{t('pageTitle')}</h1>
      {initialView && <ExploreLocationsMap initialView={initialView} options={searchParams ? mapOptions(searchParams) : undefined} signedIn={Boolean(user)} activeLayer={searchParams ? resolveMapLayer(searchParams.get('layer')) : layer}
        activeAreaId={searchParams ? resolveMapArea(searchParams.get('area')) : areaId}
        activeDistrictId={searchParams ? searchParams.get('district') || '' : districtId}
        homeLocationId={user?.homeLocationId} onViewChange={updateMapUrl} />}
    </section>;
}
