'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AcademicCapIcon, BanknotesIcon, BoltIcon, BriefcaseIcon, BuildingLibraryIcon,
  BuildingOfficeIcon, CloudIcon, CpuChipIcon, ExclamationTriangleIcon, GlobeEuropeAfricaIcon,
  HeartIcon, HomeModernIcon, LightBulbIcon, MapPinIcon, MegaphoneIcon, PaintBrushIcon,
  ScaleIcon, ShieldCheckIcon, SpeakerWaveIcon, SunIcon, TrashIcon, TrophyIcon,
  TruckIcon, UserGroupIcon, WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { useLocale, useTranslations } from 'next-intl';
import { suggestionAPI } from '@/lib/api/suggestions';
import { useAsyncData } from '@/hooks/useAsyncData';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';
import { STANDARD_MAP_TILES } from '@/lib/map-tiles';
import { formatDate } from '@/lib/utils/formatDate';

const EMPTY_FILTERS = { area: '', category: '', olderThan: '', page: 1 };
const controlClass = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800';

const icons = new Map([
  ['pothole', WrenchScrewdriverIcon], ['neglected_building', BuildingOfficeIcon],
  ['broken_lighting', BoltIcon], ['sidewalk_access', UserGroupIcon],
  ['trash', TrashIcon], ['unsafe_crossing', ExclamationTriangleIcon],
  ['flooding', CloudIcon], ['illegal_dumping', TrashIcon],
  ['graffiti_vandalism', PaintBrushIcon], ['abandoned_vehicle', TruckIcon], ['noise', SpeakerWaveIcon],
  ['Οικονομία & Φορολογία', BanknotesIcon], ['Εργασία & Κοινωνική Ασφάλιση', BriefcaseIcon],
  ['Παιδεία & Έρευνα', AcademicCapIcon], ['Υγεία & Πρόνοια', HeartIcon],
  ['Περιβάλλον & Ενέργεια', GlobeEuropeAfricaIcon], ['Αγροτική Πολιτική', SunIcon],
  ['Δημόσια Διοίκηση', BuildingLibraryIcon], ['Δικαιοσύνη & Διαφάνεια', ScaleIcon],
  ['Ανθρώπινα Δικαιώματα', UserGroupIcon], ['Εξωτερική Πολιτική & Άμυνα', ShieldCheckIcon],
  ['Μεταναστευτική Πολιτική', GlobeEuropeAfricaIcon], ['Υποδομές & Μεταφορές', TruckIcon],
  ['Ψηφιακή Πολιτική & Καινοτομία', CpuChipIcon], ['Πολιτισμός & Αθλητισμός', TrophyIcon],
  ['Τουρισμός & Ανάπτυξη', MapPinIcon], ['Τοπική Αυτοδιοίκηση & Κοινότητα', HomeModernIcon],
  ['Ασφάλεια & Πολιτική Προστασία', ShieldCheckIcon], ['Λειτουργίες Εφαρμογής', CpuChipIcon],
]);

function hasPoint({ mapLat, mapLng }) {
  return !!String(mapLat ?? '').trim() && !!String(mapLng ?? '').trim()
    && Math.abs(mapLat) <= 85.05112878 && Math.abs(mapLng) <= 180;
}

function PointThumbnail({ item, fallback }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;

  // Web Mercator coordinates in tile units. Include neighbors only where
  // the 80px crop around the pin crosses a tile edge.
  const zoom = 16;
  const count = 2 ** zoom;
  const x = (1 + item.mapLng / 180) * count / 2;
  const y = (1 - Math.asinh(Math.tan(item.mapLat * Math.PI / 180)) / Math.PI) * count / 2;
  const size = 160;
  const radius = 40 / size;
  const tiles = [];
  for (let col = Math.floor(x - radius); col < x + radius; col++) {
    for (let row = Math.floor(y - radius); row < y + radius; row++) {
      if (row < 0 || row >= count) continue;
      const src = STANDARD_MAP_TILES.url.replace('{z}', zoom).replace('{x}', (col + count) % count).replace('{y}', row);
      tiles.push(
        <Image key={src} src={src} unoptimized alt="" width={size} height={size}
          referrerPolicy={STANDARD_MAP_TILES.referrerPolicy} onError={() => setFailed(true)}
          className="absolute max-w-none" style={{
            left: `calc(50% + ${Math.round((col - x) * size)}px)`,
            top: `calc(50% + ${Math.round((row - y) * size)}px)`,
          }} />
      );
    }
  }
  return (
    <div className="relative size-full bg-slate-100">
      {tiles}
      <MapPinIcon className="absolute bottom-1/2 left-1/2 size-6 -translate-x-1/2 fill-red-600 stroke-white drop-shadow" />
    </div>
  );
}

function ActivityThumbnail({ item }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const proposal = item.kind === 'proposal';
  const Icon = icons.get(item.mapIssueType) || icons.get(item.category) || (proposal ? LightBulbIcon : MegaphoneIcon);
  const icon = <Icon className="size-7 sm:size-9" />;
  return (
    <div aria-hidden="true" className={`grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl sm:size-20 ${proposal ? 'bg-teal-50 text-teal-800' : 'bg-orange-50 text-orange-900'}`}>
      {item.photoUrl && failedUrl !== item.photoUrl ? (
        <Image src={item.photoUrl} width={80} height={80} alt="" className="size-full object-cover"
          unoptimized={item.photoUrl.startsWith('/uploads/')} onError={() => setFailedUrl(item.photoUrl)} />
      ) : hasPoint(item) ? <PointThumbnail item={item} fallback={icon} /> : icon}
    </div>
  );
}

export default function MunicipalActivity({ locationId, refreshKey, mapAvailable, mapOpen, onShowMap, onHideMap, actions, onCount }) {
  const t = useTranslations('municipality');
  const mapText = useTranslations('mapExplorer');
  const progressText = useTranslations('democracy');
  const locale = useLocale();
  const [view, setView] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const { data, loading, error, refetch } = useAsyncData(async () => {
    const result = await suggestionAPI.getMunicipalActivity(locationId, { ...filters, view, includeDescendants: false });
    if (!result?.success) throw new Error(result?.message || 'Activity unavailable');
    return result;
  }, [locationId, view, filters, refreshKey], {
    onSuccess: result => {
      if (!view && !filters.area && !filters.category && !filters.olderThan) onCount?.(result.pagination?.total);
    },
  });
  const queue = view === 'needs-response';
  const setFilter = (key, value) => setFilters({ ...filters, page: 1, [key]: value });
  const updateView = value => {
    setView(value);
    setFilters({ ...EMPTY_FILTERS, area: filters.area });
  };
  const rows = data?.data || [];

  return (
    <section id="location-issues" tabIndex={-1} aria-labelledby="municipal-activity-title" className="scroll-mt-36">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="municipal-activity-title" className="sr-only">{t('activity')}</h3>
        <div className="flex flex-wrap gap-2">{actions}</div>
        {!queue && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            {t('view')}
            <select className={controlClass} value={view} onChange={event => updateView(event.target.value)}>
              {['', 'issues', 'proposals'].map(value => <option key={value} value={value}>{t(value || 'allActivity')}</option>)}
            </select>
          </label>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-2 empty:hidden">
          {data?.canRespond && (
            <button type="button" aria-pressed={queue} onClick={() => updateView(queue ? '' : 'needs-response')}
              className={controlClass + (queue ? ' border-blue-600 bg-blue-50 font-semibold text-blue-800' : ' font-semibold hover:bg-slate-50')}>
              {t('needs-response')}
            </button>
          )}
          {mapAvailable && (
            <button type="button" onClick={onShowMap} aria-controls="location-map" className="min-h-11 px-2 text-sm font-semibold text-blue-700 hover:underline">
              {t('showMap')}
            </button>
          )}
          {mapAvailable && mapOpen && (
            <button type="button" onClick={onHideMap} aria-controls="location-map" className="min-h-11 px-2 text-sm font-medium text-slate-600 hover:underline">
              {t('hideMap')}
            </button>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3 empty:hidden">
        {data?.areas?.length > 1 && (
          <label className="grid max-w-full gap-1 text-sm font-medium text-slate-700">
            {t('neighborhood')}
            <select className={controlClass + ' max-w-full'} value={filters.area} onChange={event => setFilter('area', event.target.value)}>
              <option value="">{t('allAreas')}</option>
              {data.areas.map(area => <option key={area.id} value={area.id}>{area.name_local || area.name}</option>)}
            </select>
          </label>
        )}
        {queue && (
          <>
            <label className="grid max-w-full gap-1 text-sm font-medium text-slate-700">
              {mapText('category')}
              <select className={controlClass + ' max-w-full'} value={filters.category} onChange={event => setFilter('category', event.target.value)}>
                <option value="">{mapText('allCategories')}</option>
                {MAP_ISSUE_TYPES.map(type => <option key={type.value} value={type.value}>{mapText(`types.${type.value}`)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              {t('lastUpdate')}
              <select className={controlClass} value={filters.olderThan} onChange={event => setFilter('olderThan', event.target.value)}>
                <option value="">{t('anyTime')}</option>
                {[7, 30, 90].map(days => <option key={days} value={days}>{t('olderThan', { days })}</option>)}
              </select>
            </label>
          </>
        )}
      </div>
      {loading && <p role="status" className="mt-4 text-sm text-slate-600">{t('loadingActivity')}</p>}
      {!loading && error && (
        <div className="mt-4">
          <p role="status" className="text-sm text-slate-600">{t('activityError')}</p>
          <button type="button" className="min-h-11 text-sm font-semibold text-blue-700 hover:underline" onClick={refetch}>{t('retry')}</button>
        </div>
      )}
      {!loading && !error && !rows.length && <p role="status" className="mt-4 text-sm text-slate-600">{t(queue ? 'emptyQueue' : 'emptyActivity')}</p>}
      {!loading && !error && rows.length > 0 && (
        <ul className="mt-4 grid gap-3 lg:grid-cols-2">
          {rows.map(item => (
            <li key={item.id} className="relative flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-slate-400 hover:shadow-sm focus-within:ring-2 focus-within:ring-blue-600 sm:p-4">
              <div className="flex items-start gap-3">
                <ActivityThumbnail item={item} />
                <div className="min-w-0">
                  <p className="mb-1 break-words text-xs font-medium text-slate-600">
                    {[t(item.kind), item.location?.name_local || item.location?.name, item.mapIssueType ? mapText(`types.${item.mapIssueType}`) : item.category].filter(Boolean).join(' · ')}
                  </p>
                  <Link href={`/suggestions/${item.id}`} className="break-words font-semibold leading-snug text-slate-950 after:absolute after:inset-0 hover:underline">{item.title}</Link>
                </div>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-2 text-xs">
                <span className="rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-800">{item.stage ? progressText(`stage_${item.stage}`) : mapText(`statuses.${item.status}`)}</span>
                <time dateTime={item.updatedAt} className="text-slate-600">{t('updatedDate', { date: formatDate(item.updatedAt, locale) })}</time>
                {(queue || item.hasResponse) && (
                  <Link href={`/suggestions/${item.id}#proposal-progress`} className="relative ml-auto font-semibold text-blue-700 underline underline-offset-2">{t(queue ? 'publishResponse' : 'readResponse')}</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && rows.some(hasPoint) && (
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
          className="mt-2 block text-right text-xs text-slate-600 underline">© OpenStreetMap contributors</a>
      )}
      {!loading && !error && (data?.pagination?.totalPages > 1 || filters.page > 1) && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className={controlClass + ' disabled:opacity-40'} disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>{t('previous')}</button>
          <button type="button" className={controlClass + ' disabled:opacity-40'} disabled={filters.page >= data.pagination.totalPages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>{t('next')}</button>
        </div>
      )}
    </section>
  );
}
