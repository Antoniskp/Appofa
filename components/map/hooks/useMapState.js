'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MAP_DEFAULTS_KEY, mapOptions, mapOptionParams, updatedMapHref, readMapView, resolveMapArea, resolveMapLayer } from '@/lib/map-layers';

function updateMapUrl(patch) {
  const href = updatedMapHref(new URLSearchParams(window.location.search), patch);
  if (href !== window.location.pathname + window.location.search) {
    window.history.replaceState(null, '', href + window.location.hash);
  }
}

export default function useMapState({ layer, areaId, districtId }) {
  const searchParams = useSearchParams();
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

  return {
    initialView,
    options: searchParams ? mapOptions(searchParams) : undefined,
    activeLayer: searchParams ? resolveMapLayer(searchParams.get('layer')) : layer,
    activeAreaId: searchParams ? resolveMapArea(searchParams.get('area')) : areaId,
    activeDistrictId: searchParams ? searchParams.get('district') || '' : districtId,
    onViewChange: updateMapUrl,
  };
}
