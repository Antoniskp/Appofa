'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { geoAPI, suggestionAPI } from '@/lib/api';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';
import LoginLink from '@/components/ui/LoginLink';
import SuggestionPhotos from '@/components/suggestions/SuggestionPhotos';
import NearbySuggestions from '@/components/suggestions/NearbySuggestions';
import LocationMap from './LocationMap';

const field = 'mt-1 block min-h-11 w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-base';
const primary = 'min-h-12 rounded-xl bg-copper px-5 font-semibold text-white disabled:opacity-50';
const secondary = 'min-h-11 text-sm font-semibold text-copper hover:underline disabled:opacity-50';

export default function LocationReport({ location, childLocations, hasMap, isAuthenticated, onCancel, onCreated }) {
  const t = useTranslations('placePage');
  const map = useTranslations('mapExplorer');
  const [step, setStep] = useState(1);
  const [pin, setPin] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('other');
  const [anonymous, setAnonymous] = useState(false);
  const [photos, setPhotos] = useState([]);
  const request = useRef(0);
  const heading = useRef(null);
  const name = location.name_local || location.name;
  const fullForm = `/suggestions/new?locationId=${location.id}&type=problem`;
  useEffect(() => () => { request.current += 1; }, []);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  function resetSearch() {
    request.current += 1;
    setError('');
    setResults([]);
    setBusy('');
  }
  function selectPoint(lat, lng, label) {
    resetSearch();
    setPin({ lat: Number(lat), lng: Number(lng), label, zoom: 17 });
    setQuery('');
  }
  async function search(event) {
    event.preventDefault();
    if (query.trim().length < 3) return;
    resetSearch();
    const id = request.current;
    setBusy('search');
    try {
      const response = await geoAPI.searchAddress(query.trim(), location.id);
      if (request.current !== id) return;
      if (!response?.success) throw new Error();
      if (!response.data?.length) setError(map('noAddresses'));
      else setResults(response.data);
    } catch {
      if (request.current === id) setError(map('addressError'));
    } finally {
      if (request.current === id) setBusy('');
    }
  }
  function locate() {
    resetSearch();
    const id = request.current;
    if (!navigator.geolocation) return setError(t('gpsError'));
    setBusy('gps');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (id === request.current) selectPoint(coords.latitude, coords.longitude, t('gpsPoint'));
    }, () => {
      if (id === request.current) { setBusy(''); setError(t('gpsError')); }
    }, { timeout: 10000 });
  }
  async function publish() {
    if (busy || !pin || step !== 3 || !isAuthenticated) return;
    setBusy('post');
    setError('');
    const id = ++request.current;
    try {
      const response = await suggestionAPI.create({
        title: title.trim(), body: body.trim(), photos, type: 'problem', locationId: location.id,
        visibility: 'public', voteRestriction: 'locals_only', category: 'map_issue',
        mapLat: pin.lat, mapLng: pin.lng, mapIssueType: type, hideCreator: anonymous,
      });
      if (!response.success || !response.data) throw new Error();
      if (id === request.current) onCreated(response.data);
    } catch {
      if (id === request.current) { setError(t('postError')); setBusy(''); }
    }
  }

  return <section aria-label={map('report')} className="mx-auto max-w-2xl space-y-3 rounded-2xl border border-brand-border bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
      <span>{name} · {step} / 3</span>
      <button type="button" className={secondary} disabled={busy === 'post' || busy === 'photo'} onClick={onCancel}>{map('cancelReport')}</button>
    </div>
    <h2 tabIndex={-1} ref={heading} className="scroll-mt-40 text-xl font-semibold">{t(['where', 'what', 'review'][step - 1])}</h2>
    {!isAuthenticated ? <LoginLink className={secondary}>{t('login')}</LoginLink> : <>
      {step === 1 && <>
        <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
          <label className="min-w-0 flex-1 basis-48">{t('address')}
            <input type="search" className={field} maxLength={200} value={query} onChange={event => {
              resetSearch(); setQuery(event.target.value);
              if (event.target.value.trim()) setPin(null);
            }} />
          </label>
          <button type="submit" className={secondary} disabled={!!busy || query.trim().length < 3}>{busy === 'search' ? map('searching') : map('findAddress')}</button>
        </form>
        {results.length > 0 && <p className="text-sm text-gray-600">© <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></p>}
        {results.map((result, index) => <button key={index} type="button" className={secondary + ' block w-full border-b text-left'}
          onClick={() => selectPoint(result.lat, result.lng, result.label)}>{result.label}</button>)}
        <button type="button" disabled={!!busy} className={secondary} onClick={locate}>{busy === 'gps' ? t('loading') : t('gps')}</button>
        <p role="status" className="text-sm text-gray-700">{pin ? pin.label || t('selected') : hasMap ? map('pickPoint') : t('noMap')}</p>
        {(hasMap || pin) && <LocationMap location={location} childLocations={childLocations} picking
          className="map-picking h-64 w-full overflow-hidden rounded-xl sm:h-80"
          mapLabel={map('mapLabel', { name })} focusTarget={pin} pendingIssuePin={pin}
          onMapClick={(lat, lng) => selectPoint(lat, lng)} />}
        {pin && <NearbySuggestions lat={pin.lat} lng={pin.lng} />}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={primary} disabled={!pin || !!busy} onClick={() => { resetSearch(); setStep(2); }}>{t('next')}</button>
          {pin && <button className={secondary} onClick={() => setPin(null)}>{t('clear')}</button>}
        </div>
        <Link className={secondary + ' inline-flex items-center'} href={fullForm}>{t('withoutMap')}</Link>
      </>}
      {step === 2 && <>
        <label className="block">{map('category')}
          <select className={field} value={type} onChange={event => setType(event.target.value)}>
            {MAP_ISSUE_TYPES.map(item => <option key={item.value} value={item.value}>{map('types.' + item.value)}</option>)}
          </select>
        </label>
        <label className="block">{t('title')}<input className={field} value={title} maxLength={200} onChange={event => setTitle(event.target.value)} /></label>
        <label className="block">{t('description')}<textarea className={field} rows={4} value={body} maxLength={10000} onChange={event => setBody(event.target.value)} /></label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={anonymous} onChange={event => setAnonymous(event.target.checked)} />{t('anonymous')}</label>
        <SuggestionPhotos photos={photos} onChange={setPhotos} onBusyChange={uploading => setBusy(uploading ? 'photo' : '')} />
      </>}
      {step === 3 && <div className="space-y-3 break-words">
        <LocationMap location={location} picking pendingIssuePin={pin} focusTarget={pin}
          className="h-40 w-full overflow-hidden rounded-xl" interactive={false} showFullscreenControl={false}
          mapLabel={map('mapLabel', { name })} />
        <p className="text-sm text-gray-600">{pin.label || name} · {map('types.' + type)}</p>
        <h3 className="font-semibold">{title}</h3>
        <p className="whitespace-pre-wrap">{body}</p>
        <SuggestionPhotos photos={photos} />
        <p className="rounded-xl bg-ivory p-3 text-sm">{t('public')} {t(anonymous ? 'hidden' : 'named')}</p>
      </div>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {step > 1 && <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={secondary} disabled={!!busy} onClick={() => { setError(''); setStep(step - 1); }}>{t('back')}</button>
        {step === 2 ? <button type="button" className={primary} disabled={!!busy} onClick={() => {
          if (title.trim().length < 5 || body.trim().length < 10) return setError(t('length'));
          setError(''); setStep(3);
        }}>{t('review')}</button>
          : <button type="button" className={primary} disabled={!!busy} onClick={publish}>{busy ? t('loading') : t('publish')}</button>}
      </div>}
    </>}
  </section>;
}
