'use client';

import Link from 'next/link';
import { useTranslations, useFormatter, useNow } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import { getVisibleAdminNavSections } from './adminNav';

export default function AdminQueues() {
  const t = useTranslations('adminWorkspace');
  const format = useFormatter();
  const { user } = useAuth();
  const { data, loading, refetch } = useAdminQueues();
  const reports = data['/admin/reports'];
  const queues = getVisibleAdminNavSections(user?.role).find((section) => section.label === 'Queues')?.items || [];
  const now = useNow({ updateInterval: 60000 });
  const active = queues.filter(item => data[item.href]?.count > 0)
    .sort((a, b) => (Date.parse(data[a.href].oldestAt) || Infinity) - (Date.parse(data[b.href].oldestAt) || Infinity));
  const unknown = queues.filter(item => data[item.href]?.count == null);
  const empty = queues.filter(item => data[item.href]?.count === 0);
  const total = active.reduce((sum, item) => sum + data[item.href].count, 0);

  function renderQueue({ href, label, queueQuery, queueLabel }) {
    const { count, oldestAt } = data[href] || {};
    const status = count == null ? t(loading ? 'loading' : 'unavailable') : t(count ? 'awaitingReview' : 'noWaiting');
    const hrefWithFilters = queueQuery ? `${href}?${queueQuery}` : href;
    return (
      <Link key={href} href={hrefWithFilters}
        className={`rounded-lg border p-4 hover:border-blue-500 ${count ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}`}>
        <span className="block text-sm text-gray-700">{t(queueLabel || `nav.${label.replace(/[^a-zA-Z]/g, '')}`)}</span>
        <strong className="block text-3xl my-2">{count == null ? (loading ? '…' : '—') : format.number(count)}</strong>
        <span className="block text-xs text-gray-600">{status}</span>
        {oldestAt && <span className="block text-xs text-gray-600 mt-1">
          {t('oldestItem', { age: format.relativeTime(new Date(oldestAt), now) })}
        </span>}
      </Link>
    );
  }

  const grid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3';
  return <section className="mb-8 space-y-4" aria-label={t('needsAttention')}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{t('needsAttention')}</h2>
      <button onClick={refetch} disabled={loading} className="text-blue-700 underline disabled:opacity-50">{t('refresh')}</button>
    </div>
    {!unknown.length && <p role="status" className="font-medium">
      {total ? t('pendingTotal', { count: format.number(total) }) : t('noWaiting')}
    </p>}
    {(active.length > 0 || unknown.length > 0) && (
      <div className={grid}>{active.map(renderQueue)}{unknown.map(renderQueue)}</div>
    )}
    {reports?.reports?.length > 0 && (
      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <h3 className="font-semibold mb-3">{t('oldestReports')}</h3>
        <ul className="divide-y divide-gray-100">
          {reports.reports.map(report => (
            <li key={report.id} className="py-2 flex flex-wrap justify-between gap-3">
              <Link className="text-blue-700 underline" href={`/admin/reports?status=pending&order=asc&report=${report.id}`}>
                {t('reportNumber', { id: report.id })}
              </Link>
              <span className="text-sm text-gray-600">{format.relativeTime(new Date(report.createdAt), now)}</span>
            </li>
          ))}
        </ul>
      </div>
    )}
    {empty.length > 0 && (
      <details>
        <summary className="cursor-pointer text-sm font-medium text-gray-700">{t('emptyQueues', { count: empty.length })}</summary>
        <div className={`${grid} mt-3`}>{empty.map(renderQueue)}</div>
      </details>
    )}
  </section>;
}
