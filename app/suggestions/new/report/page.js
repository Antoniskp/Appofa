'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { suggestionAPI } from '@/lib/api';
import { locationAPI } from '@/lib/api/locations';
import { nearbyMunicipalities } from '@/lib/map-utils';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';
import LoginLink from '@/components/ui/LoginLink';
import CurrentLocation from '@/components/ui/CurrentLocation';
import CascadingLocationSelector from '@/components/ui/CascadingLocationSelector';
import NearbySuggestions from '@/components/suggestions/NearbySuggestions';
import SuggestionPhotos from '@/components/suggestions/SuggestionPhotos';

const Picker = dynamic(() => import('@/components/map/LocationPickerMap'), {
  ssr: false,
  loading: () => <div className="h-52 animate-pulse rounded-xl bg-gray-100" />,
});
const action = 'block w-full rounded-xl bg-blue-700 px-4 py-3 text-center font-semibold text-white disabled:opacity-60';

export default function ReportPage() {
  const { user, loading } = useAuth();
  const t = useTranslations('localReport');
  const nav = useTranslations('nav');
  return <div className="mx-auto max-w-xl space-y-4 bg-white p-4 sm:my-6 sm:rounded-2xl sm:p-6">
    <h1 className="text-xl font-bold text-blue-950">{t('title')}</h1>
    {!loading && (user ? <ReportForm /> : <>
      <p>{t('login')}</p>
      <LoginLink redirectTo="/suggestions/new/report" className={action}>{nav('login')}</LoginLink>
      <Link href="/map?layer=issues" className="block text-center text-blue-800 underline">{t('map')}</Link>
    </>)}
  </div>;
}

function ReportForm() {
  const t = useTranslations('localReport');
  const types = useTranslations('mapExplorer.types');
  const locale = useLocale();
  const [point, setPoint] = useState(null);
  const [devicePin, setDevicePin] = useState(null);
  const [centers, setCenters] = useState(null);
  const [manual, setManual] = useState(false);
  const [areaId, setAreaId] = useState(null);
  const [issue, setIssue] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [published, setPublished] = useState(null);

  useEffect(() => {
    let active = true;
    locationAPI.getMunicipalityCenters().then(response => {
      if (active) setCenters(response.success ? response.locations : []);
    }).catch(() => { if (active) setCenters([]); });
    return () => { active = false; };
  }, []);

  const nearest = point && centers && nearbyMunicipalities(point, centers)[0];
  const locationId = manual ? areaId : nearest?.id;
  function movePin(next) {
    setPoint(next);
    setManual(false);
    setAreaId(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || uploading || !point || !issue || !locationId) return;
    setSaving(true);
    setError('');
    const title = `${types(issue)} · ${t('title')}`;
    const details = description.trim();
    try {
      const response = await suggestionAPI.create({
        type: 'problem', visibility: 'public', locationId, photos,
        mapLat: point.lat, mapLng: point.lng, mapIssueType: issue,
        title, body: details.length >= 10 ? details : [title, details].filter(Boolean).join('\n\n'),
      });
      if (!response.success) throw new Error(response.message);
      if (response.pendingReview) {
        setPending(response.message);
        setSaving(false);
        return;
      }
      setPublished(response.data.id);
    } catch (err) {
      setError(err.message || t('error'));
      setSaving(false);
    }
  }

  if (pending) return <p role="status">{pending}</p>;

  if (published) return <>
    <p role="status" className="text-lg font-semibold text-green-800">{t('success')}</p>
    <Link className={action} href={`/map?layer=issues&lat=${point.lat}&lng=${point.lng}&zoom=17&marker=issue-${published}`}>{t('map')}</Link>
    <Link className="block text-center text-blue-800 underline" href={`/suggestions/${published}`}>{t('view')}</Link>
  </>;

  return <form onSubmit={submit}>
    <fieldset disabled={saving} className="min-w-0 space-y-4">
      <p className="text-sm text-gray-600">Για την αναφορά αρκεί να έχεις δηλώσει κατοικία στην περιοχή <Link className="font-semibold underline" href="/profile#location-politics">στο προφίλ σου</Link>.</p>
      <CurrentLocation autoLocate mode="pin" lat={point?.lat} lng={point?.lng} disabled={saving}
        onSelect={pin => { setDevicePin(pin); movePin(pin); }} />
      <div className="isolate">
        <Picker lat={point?.lat} lng={point?.lng} focusTarget={devicePin} hint={t('hint')}
          className="h-52 w-full overflow-hidden rounded-xl" onChange={pin => { if (!saving) movePin(pin); }} />
      </div>
      {point && <>
        {!manual && nearest ? <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 text-sm">
          <div>{t('area')}<strong className="block">{(locale === 'el' && nearest.name_local) || nearest.name}</strong></div>
          <button type="button" className="min-h-11 text-blue-800 underline" onClick={() => setManual(true)}>{t('change')}</button>
        </div> : centers === null ? <p role="status">{t('locating')}</p> : <>
          <h2 className="font-semibold">{t('manual')}</h2>
          <CascadingLocationSelector value={areaId} onChange={id => { setManual(true); setAreaId(id); }} />
        </>}
        <NearbySuggestions compact lat={point.lat} lng={point.lng} />
      </>}
      <label className="block font-semibold">{t('type')}
        <select required value={issue} onChange={event => setIssue(event.target.value)} className="mt-1 block w-full rounded-xl border p-3 font-normal">
          <option value="" disabled>—</option>
          {MAP_ISSUE_TYPES.map(({ value }) => <option key={value} value={value}>{types(value)}</option>)}
        </select>
      </label>
      <SuggestionPhotos quickReport photos={photos} onChange={setPhotos} onBusyChange={setUploading} disabled={saving} />
      <label className="block font-semibold">{t('details')}
        <textarea rows={2} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)}
          className="mt-1 block w-full rounded-xl border p-3 font-normal" />
      </label>
      <p className="text-sm text-gray-600">{t('notice')}</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {(!point || !locationId || !issue) && <p className="text-sm">{t('required')}</p>}
      <button className={action} disabled={saving || uploading || !point || !locationId || !issue}>
        {t(saving ? 'saving' : uploading ? 'uploading' : 'submit')}
      </button>
    </fieldset>
  </form>;
}
