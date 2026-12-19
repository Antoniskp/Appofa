'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import ExploreLocationsMap from '@/components/locations/ExploreLocationsMap';
import { mapLayerHref, readMapView, resolveMapArea, resolveMapLayer } from '@/lib/map-layers';

function updateMapUrl({ layer, districtId, areaId }) {
  const current = new URLSearchParams(window.location.search);
  const href = mapLayerHref(layer ?? resolveMapLayer(current.get('layer')),
    districtId ?? current.get('district') ?? '', areaId === undefined ? resolveMapArea(current.get('area')) : areaId);
  window.history.replaceState(null, '', href);
}

export default function MapPageClient({ layer, areaId, districtId }) {
  const t = useTranslations('homeMap');
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [initialView] = useState(() => readMapView(searchParams));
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
      <ExploreLocationsMap initialView={initialView} activeLayer={searchParams ? resolveMapLayer(searchParams.get('layer')) : layer}
        activeAreaId={searchParams ? resolveMapArea(searchParams.get('area')) : areaId}
        activeDistrictId={searchParams ? searchParams.get('district') || '' : districtId}
        homeLocationId={user?.homeLocationId} onViewChange={updateMapUrl} />
    </section>;
}
