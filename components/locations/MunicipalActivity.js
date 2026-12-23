'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { suggestionAPI } from '@/lib/api/suggestions';
import { useAsyncData } from '@/hooks/useAsyncData';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';
import { formatDate } from '@/lib/utils/formatDate';

const EMPTY_FILTERS = { area: '', category: '', olderThan: '', page: 1 };
const controlClass = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800';

export default function MunicipalActivity({ locationId, refreshKey, mapAvailable, mapOpen, onShowMap, onHideMap, actions, onCount }) {
  const t = useTranslations('municipality');
  const mapText = useTranslations('mapExplorer');
  const progressText = useTranslations('democracy');
  const locale = useLocale();
  const [view, setView] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const { data, loading, error, refetch } = useAsyncData(async () => {
    const result = await suggestionAPI.getMunicipalActivity(locationId, { ...filters, view });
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
        <div className="flex flex-wrap gap-x-3">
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
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {!queue && <label className="grid gap-1 text-sm font-medium text-slate-700">
          {t('view')}
          <select className={controlClass} value={view} onChange={event => updateView(event.target.value)}>
            {['', 'issues', 'proposals'].map(value => <option key={value} value={value}>{t(value || 'allActivity')}</option>)}
          </select>
        </label>}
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
        <ul className="mt-3 divide-y divide-slate-200">
          {rows.map(item => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                <Link href={`/suggestions/${item.id}`} className="break-words font-semibold text-slate-950 hover:text-blue-700 hover:underline">{item.title}</Link>
                <p className="mt-1 break-words text-sm text-slate-600">
                  {[t(item.kind), item.location?.name_local || item.location?.name, item.mapIssueType && mapText(`types.${item.mapIssueType}`)].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-medium text-slate-800">{item.stage ? progressText(`stage_${item.stage}`) : mapText(`statuses.${item.status}`)}</span>
                <time dateTime={item.updatedAt} className="text-slate-600">{t('updatedDate', { date: formatDate(item.updatedAt, locale) })}</time>
                {(queue || item.hasResponse) && (
                  <Link href={`/suggestions/${item.id}#proposal-progress`} className="font-semibold text-blue-700 underline underline-offset-2">{t(queue ? 'publishResponse' : 'readResponse')}</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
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
