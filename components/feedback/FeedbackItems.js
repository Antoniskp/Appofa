'use client';

import { useFormatter, useTranslations } from 'next-intl';

export const fieldClass = 'w-full min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 focus:border-blue-600 focus:outline focus:outline-2 focus:outline-blue-600';
export const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50';
export const primaryClass = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50';

const labelClass = 'rounded-md px-2 py-1';
const neutralColor = 'bg-gray-100 text-gray-800';
export const statusColors = {
  pending: 'bg-amber-100 text-amber-900',
  reviewing: 'bg-sky-100 text-sky-900',
  planned: 'bg-indigo-100 text-indigo-900',
  shipped: 'bg-green-100 text-green-900',
  closed: neutralColor,
};
export const typeColors = {
  bug: 'bg-red-100 text-red-900',
  improvement: 'bg-teal-100 text-teal-900',
  idea: 'bg-purple-100 text-purple-900',
};

export function FeedbackCard({ item, showVisibility, colorLabels = false, children }) {
  const t = useTranslations('feedback');
  const format = useFormatter();
  const typeColor = colorLabels ? (typeColors[item.type] ?? neutralColor) : 'bg-blue-50 text-blue-800';
  const statusClass = colorLabels ? `${labelClass} ${statusColors[item.status] ?? neutralColor}` : undefined;

  return (
    <article className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-gray-600">
        <span className={`${labelClass} ${typeColor}`}>{t('types.' + item.type)}</span>
        <span className={statusClass}>{t('statuses.' + item.status)}</span>
        {showVisibility && <span>{t(item.isPrivate ? 'privateVisibility' : item.published ? 'publicVisibility' : 'awaitingPublication')}</span>}
        <time dateTime={item.createdAt}>{format.dateTime(new Date(item.createdAt), { dateStyle: 'medium', timeZone: 'UTC' })}</time>
      </div>
      <h3 className="mt-2 break-words text-lg font-semibold leading-snug text-gray-900">{item.title}</h3>
      {item.details && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">{item.details}</p>}
      {showVisibility && item.sourcePath && (
        <p className="mt-3 break-all text-sm text-gray-600">{t('source', { path: item.sourcePath })}</p>
      )}
      {children}
    </article>
  );
}

export function FeedbackPager({ page, hasMore, onPageChange, disabled = false }) {
  const t = useTranslations('feedback');
  if (page === 1 && !hasMore) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
      <button className={actionClass} type="button" disabled={disabled || page === 1} onClick={() => onPageChange(page - 1)}>{t('previous')}</button>
      <span className="text-sm text-gray-700">{t('page', { page })}</span>
      <button className={actionClass} type="button" disabled={disabled || !hasMore} onClick={() => onPageChange(page + 1)}>{t('next')}</button>
    </div>
  );
}

export function FeedbackListState({ loading, error, empty, retry }) {
  const t = useTranslations('feedback');
  if (loading) return <p role="status" className="text-sm text-gray-700">{t('loading')}</p>;
  if (error) return (
    <div className="space-y-2">
      <p role="alert" className="text-sm text-red-700">{t('loadError')}</p>
      <button className={actionClass} type="button" onClick={() => retry()}>{t('retry')}</button>
    </div>
  );
  return <p className="text-sm text-gray-700">{t(empty)}</p>;
}
