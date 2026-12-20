'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { calendarAPI } from '@/lib/api/calendar';
import { locationAPI } from '@/lib/api/locations';
import { hasMapPoint } from '@/lib/map-utils';
import LocationSelector from '@/components/ui/LocationSelector';
import { EVENT_CATEGORIES } from '@/lib/calendar/categories';
import { localDateTime, toInstant, shiftDate } from '@/lib/calendar/dates';
import { useAuth } from '@/lib/auth-context';
import LoginLink from '@/components/ui/LoginLink';
import { useTranslations } from 'next-intl';
import TimezoneSelector from './TimezoneSelector';

const LocationPickerMap = dynamic(() => import('@/components/map/LocationPickerMap'), { ssr: false });

export default function EventForm({ locationId: initialLocationId = '', initialCategory, initialDay, draft, event, onSaved }) {
  const router = useRouter();
  const t = useTranslations('calendar');
  const { user, loading } = useAuth();
  const [locationId, setLocationId] = useState(event?.locationId || initialLocationId);
  const [category, setCategory] = useState(event?.category || (EVENT_CATEGORIES.includes(initialCategory) ? initialCategory : 'community'));
  const [allDay, setAllDay] = useState(event?.allDay || false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [timezone, setTimezone] = useState(event?.timezone || 'Europe/Athens');
  const [pin, setPin] = useState({ lat: event?.mapLat ?? '', lng: event?.mapLng ?? '' });
  const [mapOpen, setMapOpen] = useState(false);
  const [mapArea, setMapArea] = useState(null);
  const hasPin = hasMapPoint(pin);
  const hasPinInput = pin.lat !== '' || pin.lng !== '';

  useEffect(() => {
    if (!mapOpen || hasPinInput || !locationId) return;
    let active = true;
    locationAPI.getById(locationId).then(({ location }) => {
      if (active) setMapArea({ locationId, location });
    }).catch(() => {});
    return () => { active = false; };
  }, [mapOpen, hasPinInput, locationId]);

  async function submit(e) {
    e.preventDefault();
    if (hasPinInput && !hasPin) {
      setMapOpen(true);
      setError(t('invalidPin'));
      return;
    }
    setSaving(true); setError('');
    try {
      const form = Object.fromEntries(new FormData(e.currentTarget));
      const data = { ...form, locationId, allDay,
        start: allDay ? `${form.start}T00:00:00.000Z` : toInstant(form.start, form.timezone),
        end: allDay ? `${shiftDate(form.end, 1)}T00:00:00.000Z` : toInstant(form.end, form.timezone),
        mapLat: hasPin ? Number(pin.lat) : null, mapLng: hasPin ? Number(pin.lng) : null };
      const result = event ? await calendarAPI.update(event.id, { ...data, revision: event.revision }) : await calendarAPI.create(data);
      if (onSaved) await onSaved();
      else router.push(`/events/${result.data.id}`);
    } catch (err) { setError(err.code && t.has(err.code) ? t(err.code) : err.message); } finally { setSaving(false); }
  }
  const input = (name, label, required = false, maxLength = 200, defaultValue = event?.[name] || '') => <label className="block space-y-1">{label}<input name={name} required={required} maxLength={maxLength} defaultValue={defaultValue} className="block w-full rounded-lg border p-2" /></label>;
  function defaultDate(name) {
    if (event) {
      if (!allDay) return localDateTime(event[name], event.timezone);
      const date = event[name].slice(0, 10);
      return name === 'end' && event.allDay ? shiftDate(date, -1) : date;
    }
    if (!initialDay) return '';
    return allDay ? initialDay : initialDay + (name === 'start' ? 'T18:00' : 'T18:45');
  }
  if (loading) return <p>{t('loading')}</p>;
  if (!user) return <LoginLink className="text-blue-700">{t('signIn')}</LoginLink>;
  return <form onSubmit={submit} className="space-y-4">
    {category === 'borrowers' && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">{t('borrowerWarning')}</p>}
    {!event && <div><p className="mb-1">{t('location')}</p><LocationSelector value={locationId} onChange={setLocationId} allowClear={false} searchOnServer placeholder={t('location')} labels={t.raw('locationPicker')} /></div>}
    {input('title', t('eventTitle'), true, 200, event?.title ?? draft?.title ?? '')}
    <label className="block">{t('description')}<textarea name="description" required maxLength={10000} defaultValue={event?.description ?? draft?.description} rows={draft ? 9 : 5} className="block w-full rounded-lg border p-2" /></label>
    <label className="flex gap-2"><input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} />{t('allDay')}</label>
    <p className="text-sm text-gray-600">{t(allDay ? 'allDayHint' : 'timeHint')}</p>
    {['start', 'end'].map(name => <label key={`${name}-${allDay}`} className="block">{t(name)}<input type={allDay ? 'date' : 'datetime-local'} name={name} required defaultValue={defaultDate(name)} className="block w-full rounded-lg border p-2" /></label>)}
    <TimezoneSelector value={timezone} onChange={setTimezone} />
    {input('venue', t('venue'), false, 500)}
    <div className="space-y-3 rounded-lg border p-3">
      <button type="button" aria-expanded={mapOpen} aria-controls="event-map-picker"
        className="min-h-11 rounded-lg px-2 text-sm font-semibold text-blue-700 hover:bg-ivory"
        onClick={() => setMapOpen(value => !value)}>
        {t(mapOpen ? 'hideMap' : hasPinInput ? 'editPin' : 'addPin')}
      </button>
      <div id="event-map-picker" hidden={!mapOpen} className="space-y-3">
        {mapOpen && <>
          <LocationPickerMap lat={pin.lat} lng={pin.lng} defaultCenter={mapArea?.locationId === locationId ? mapArea.location : undefined}
            className="isolate h-64 w-full overflow-hidden rounded-lg" hint={t('pinHint')}
            onChange={({ lat, lng }) => setPin({ lat: lat.toFixed(6), lng: lng.toFixed(6) })} />
          <div className="grid grid-cols-2 gap-3">
            {[['lat', 'latitude', 90], ['lng', 'longitude', 180]].map(([key, label, limit]) => <label key={key} className="min-w-0 text-sm">
              {t(label)}<input type="number" step="any" min={-limit} max={limit} value={pin[key]}
                onChange={e => setPin({ ...pin, [key]: e.target.value })} className="mt-1 block w-full rounded-lg border p-2" />
            </label>)}
          </div>
          {hasPinInput && <button type="button" onClick={() => setPin({ lat: '', lng: '' })} className="min-h-11 text-sm text-red-700 underline">{t('removePin')}</button>}
        </>}
      </div>
    </div>
    {input('organizer', t('organizer'))}{input('sourceUrl', t('sourceUrl'), false, 2048)}
    <label className="block">{t('category')}<select name="category" value={category} onChange={e => setCategory(e.target.value)} className="block w-full rounded-lg border p-2">{EVENT_CATEGORIES.map(value => <option key={value} value={value}>{t(`categories.${value}`)}</option>)}</select></label>
    <p className="text-sm text-gray-600">{t('moderationHint')}</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <button disabled={saving || !locationId} className="rounded-lg bg-blue-600 px-5 py-2 text-white disabled:opacity-50">{t(saving ? 'saving' : 'save')}</button>
  </form>;
}
