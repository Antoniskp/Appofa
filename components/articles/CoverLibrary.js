'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircleIcon } from '@heroicons/react/24/solid';
import { mediaAPI } from '@/lib/api';
import { safeCoverUrl } from '@/lib/utils/coverImage';

const control = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50';
const mb = bytes => (bytes / 1048576).toFixed(1);
export const coverUrl = asset => safeCoverUrl(asset?.variants?.articleCover?.url || asset?.url);

export default function CoverLibrary({ selectedId, candidate, onPreview }) {
  const t = useTranslations('articles');
  const [filters, setFilters] = useState({ search: '', dateFrom: '', dateTo: '', sort: 'createdAt-desc', page: 1 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const update = changes => setFilters(current => ({ ...current, page: 1, ...changes }));

  useEffect(() => {
    let active = true;
    const { sort, search, dateFrom, dateTo, page } = filters;
    const [sortBy, sortDir] = sort.split('-');
    const load = async () => {
      try {
        const response = await mediaAPI.list({
          usageType: 'article_cover', shared: 'true', limit: 12, page, sortBy, sortDir,
          search: search.trim() || undefined, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined,
        });
        if (active) {
          setResult(response);
          setError(false);
        }
      } catch {
        if (active) setError(true);
      }
    };
    const timer = setTimeout(load, search ? 250 : 0);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('focus', load);
    };
  }, [filters, revision]);

  const quota = result?.quota;
  const pages = result?.pagination?.totalPages || 1;
  return (
    <div className="min-w-0 space-y-3">
      <input type="search" className={control + ' w-full'} aria-label={t('media_search_placeholder')}
        placeholder={t('media_search_placeholder')} value={filters.search} onChange={event => update({ search: event.target.value })} />
      <div className="flex flex-wrap items-end gap-2 text-xs text-gray-600">
        <select className={control} aria-label={t('cover_sort')} value={filters.sort} onChange={e => update({ sort: e.target.value })}>
          <option value="createdAt-desc">{t('cover_new')}</option>
          <option value="createdAt-asc">{t('cover_old')}</option>
          <option value="size-desc">{t('cover_size')}</option>
        </select>
        {['dateFrom', 'dateTo'].map(key => (
          <label key={key}>{t('cover_' + key)}
            <input type="date" className={control + ' block'} value={filters[key]}
              min={key === 'dateTo' ? filters.dateFrom : undefined} max={key === 'dateFrom' ? filters.dateTo : undefined}
              onChange={e => update({ [key]: e.target.value })} />
          </label>
        ))}
      </div>
      {error ? <button type="button" className={control} onClick={() => setRevision(n => n + 1)}>{t('cover_retry')}</button>
        : !result ? <p role="status">{t('media_loading_button')}</p>
          : !result.media?.length ? <p>{t('media_empty_library')}</p> : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {result.media.map(asset => {
                const selected = String(candidate?.id || selectedId) === String(asset.id);
                return (
                  <button type="button" key={asset.id} aria-pressed={selected} onClick={() => onPreview(asset)}
                    className={`relative overflow-hidden rounded-lg bg-gray-100 hover:ring-2 hover:ring-blue-400 ${selected ? 'ring-2 ring-blue-600 ring-offset-2' : ''}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" className="aspect-video w-full object-cover" src={safeCoverUrl(asset.variants?.thumbnail?.url) || coverUrl(asset) || undefined}
                      alt={asset.altText || asset.originalName || '#' + asset.id} />
                    {selected && <CheckCircleIcon className="absolute right-2 top-2 size-6 rounded-full bg-white text-blue-600" />}
                  </button>
                );
              })}
            </div>
          )}
      {pages > 1 && <div className="flex items-center justify-center gap-3">
        <button type="button" className={control} aria-label={t('cover_prev')} disabled={filters.page <= 1} onClick={() => update({ page: filters.page - 1 })}>←</button>
        {filters.page} / {pages}
        <button type="button" className={control} aria-label={t('cover_next')} disabled={filters.page >= pages} onClick={() => update({ page: filters.page + 1 })}>→</button>
      </div>}
      {quota?.totalBytes > 0 && <div className="text-xs text-gray-600">
        {t('media_quota_status')} · {mb(quota.usedBytes)} / {mb(quota.totalBytes)} MB
        <progress className="mt-1 block h-2 w-full accent-blue-600" aria-label={t('media_quota_status')} value={quota.usedBytes} max={quota.totalBytes} />
      </div>}
    </div>
  );
}
