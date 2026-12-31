'use client';

import { useEffect, useRef } from 'react';
import useMapState from './hooks/useMapState';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import ExploreLocationsMap from '@/components/locations/ExploreLocationsMap';
export default function MapPageClient({ layer, areaId, districtId }) {
  const t = useTranslations('homeMap');
  const map = useMapState({ layer, areaId, districtId });
  const { user } = useAuth();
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
      {map.initialView && <ExploreLocationsMap {...map} signedIn={Boolean(user)} homeLocationId={user?.homeLocationId} />}
    </section>;
}
