'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import ExploreLocationsMap from '@/components/locations/ExploreLocationsMap';
import { mapLayerHref, resolveMapArea, resolveMapLayer } from '@/lib/map-layers';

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
  return <div className="app-container py-3 sm:py-5">
    <header className="mb-3">
      <h1 className="text-2xl font-semibold tracking-tight text-charcoal sm:text-3xl">{t('pageTitle')}</h1>
      <p className="mt-1 text-sm leading-relaxed text-gray-600">{t('pageDescription')}</p>
    </header>
    <section aria-label={t('pageTitle')}>
      <ExploreLocationsMap activeLayer={searchParams ? resolveMapLayer(searchParams.get('layer')) : layer}
        activeAreaId={searchParams ? resolveMapArea(searchParams.get('area')) : areaId}
        activeDistrictId={searchParams ? searchParams.get('district') || '' : districtId}
        homeLocationId={user?.homeLocationId} onViewChange={updateMapUrl} />
    </section>
  </div>;
}
