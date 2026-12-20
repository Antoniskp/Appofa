'use client';

import dynamic from 'next/dynamic';
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

const LocationPickerMap = dynamic(() => import('@/components/map/LocationPickerMap'), { ssr: false });

export default function ArticleMapPin({ pin, onChange, defaultCenter }) {
  const t = useTranslations('articles');
  const [open, setOpen] = useState(false);
  const id = `article-map-${useId()}`;
  const placed = pin?.mapLat != null && pin?.mapLng != null;

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="min-h-11 font-semibold text-blue-700 underline"
          aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {t(open ? 'hide_map' : placed ? 'edit_pin' : 'add_pin')}
        </button>
        {placed && <>
          <span>{pin.mapLat}, {pin.mapLng}</span>
          <button type="button" className="min-h-11 text-red-700 underline"
            onClick={() => onChange({ mapLat: null, mapLng: null })}>{t('remove_pin')}</button>
        </>}
      </div>
      <div id={id} hidden={!open}>
        {open && <LocationPickerMap lat={pin?.mapLat} lng={pin?.mapLng} defaultCenter={defaultCenter}
          className="isolate h-72 w-full overflow-hidden rounded-lg" hint={t('pin_hint')}
          onChange={({ lat, lng }) => onChange({ mapLat: Number(lat.toFixed(6)), mapLng: Number(lng.toFixed(6)) })} />}
      </div>
    </div>
  );
}
