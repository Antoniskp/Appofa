'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MapPinIcon } from '@heroicons/react/24/outline';
import { locationAPI } from '@/lib/api/locations';
import { hasMapPoint, nearbyMunicipalities } from '@/lib/map-utils';

// A single fix. Only the dedicated report form starts it on entry.
export default function CurrentLocation({ mode, onSelect, disabled = false, lat, lng, locationId, autoLocate = false }) {
  const t = useTranslations('currentLocation');
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const request = useRef(0);
  const withPin = mode === 'pin' || mode === 'areaPin';
  const withArea = mode === 'area' || mode === 'areaPin';

  // An outstanding browser prompt must never overwrite a later manual pin.
  useEffect(() => {
    setPending(false);
    setError('');
    setResult(previous => previous?.point?.lat === lat && previous?.point?.lng === lng && !previous?.areas ? previous : null);
    return () => { request.current += 1; };
  }, [lat, lng, locationId, disabled]);

  useEffect(() => {
    if (!autoLocate || disabled || lat != null || lng != null) return;
    const initialRequest = request.current;
    const timer = setTimeout(() => {
      if (request.current === initialRequest) locate();
    }, 0);
    return () => clearTimeout(timer);
    // Only on entry. Retries are explicit and a manual pin always wins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function locate() {
    const id = ++request.current;
    setResult(null);
    setError('');
    if (window.isSecureContext === false) return setError('insecure');
    if (!navigator.geolocation) return setError('unsupported');
    setPending(true);
    const fail = err => {
      if (request.current !== id) return;
      setPending(false);
      setError(err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable');
    };
    const found = async ({ coords }) => {
      if (request.current !== id) return;
      const { latitude, longitude, accuracy } = coords;
      if (!hasMapPoint({ lat: latitude, lng: longitude })) return fail();
      const point = { lat: Number(latitude.toFixed(5)), lng: Number(longitude.toFixed(5)) };
      if (withArea) {
        try {
          const response = await locationAPI.getMunicipalityCenters();
          if (request.current !== id) return;
          if (!response.success) throw new Error();
          const areas = nearbyMunicipalities(point, response.locations);
          if (areas.length) setResult({ areas, point: withPin ? point : undefined, accuracy });
          else setError('noMatch');
        } catch {
          if (request.current === id) setError('lookupFailed');
        } finally {
          if (request.current === id) setPending(false);
        }
      } else {
        setPending(false);
        if (withPin) setResult({ point, accuracy });
        onSelect(point);
      }
    };
    try {
      navigator.geolocation.getCurrentPosition(found, fail, {
        enableHighAccuracy: withPin, timeout: 12000, maximumAge: withPin ? 0 : 60000,
      });
    } catch (err) {
      fail(err);
    }
  }

  const name = area => (locale === 'el' && area?.name_local) || area?.name;
  const showAccuracy = withPin && Number.isFinite(result?.accuracy) && !result.areas;
  return <div className="space-y-1.5">
    <button type="button" disabled={disabled || pending} aria-busy={pending} onClick={locate}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-copper/40 bg-white px-3 text-sm font-semibold text-copper hover:bg-ivory disabled:opacity-60">
      <MapPinIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {t(pending ? 'locating' : mode === 'browse' ? 'nearMe' : 'use')}
    </button>
    {mode !== 'browse' && <p className="text-xs leading-5 text-gray-600">{t(withPin ? 'pinHint' : 'areaHint')}</p>}
    <div aria-live="polite" className="space-y-1 text-sm">
      {error && <p className="text-red-700">{t(error)}</p>}
      {showAccuracy && <p className="text-gray-700">{t('accuracy', { meters: Math.ceil(result.accuracy) })}</p>}
      {result?.areas && <>
        <p className="font-medium text-charcoal">{t('choose')}</p>
        {result.areas.map(area => <button key={area.id} type="button" disabled={disabled}
          className="block min-h-11 w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-left text-copper hover:bg-ivory"
          onClick={() => {
            setResult(withPin ? { point: result.point, accuracy: result.accuracy } : null);
            onSelect({ ...result.point, locationId: area.id });
          }}>
          <strong>{name(area)}</strong> <span className="text-xs text-gray-600">{name(area.parent)}</span>
        </button>)}
      </>}
    </div>
  </div>;
}
