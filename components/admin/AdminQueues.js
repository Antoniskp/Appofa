'use client';

import Link from 'next/link';
import { useTranslations, useFormatter } from 'next-intl';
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
  return <section className="mb-8 space-y-4" aria-label={t('needsAttention')}>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{t('needsAttention')}</h2>
      <button onClick={refetch} disabled={loading} className="text-blue-700 underline disabled:opacity-50">{t('refresh')}</button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {queues.map(({ href, label, queueQuery, queueLabel }) => {
        const { count, oldestAt } = data[href] || {};
        const status = count == null ? t(loading ? 'loading' : 'unavailable') : t(count ? 'awaitingReview' : 'noWaiting');
        return <Link key={href} href={queueQuery ? `${href}?${queueQuery}` : href} className="rounded-lg border border-gray-200 bg-white p-4 hover:border-blue-400">
          <span className="block text-sm text-gray-700">{t(queueLabel || `nav.${label.replace(/[^a-zA-Z]/g, '')}`)}</span>
          <strong className="block text-3xl my-2">{count == null ? (loading ? '…' : '—') : format.number(count)}</strong>
          <span className="block text-xs text-gray-600">{status}</span>
          {oldestAt && <span className="block text-xs text-gray-600 mt-1">{t('oldestItem', { age: format.relativeTime(new Date(oldestAt)) })}</span>}
        </Link>;
      })}
    </div>
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <h3 className="font-semibold mb-3">{t('oldestReports')}</h3>
      {!reports && loading ? <p role="status">{t('loading')}</p>
        : reports?.count == null ? <p role="alert">{t('unavailable')} <button className="text-blue-700 underline" onClick={refetch} disabled={loading}>{t('retry')}</button></p>
          : reports.reports?.length ? <ul className="divide-y divide-gray-100">{reports.reports.map((report) => <li key={report.id} className="py-2 flex justify-between gap-3">
            <Link className="text-blue-700 underline" href={`/admin/reports?status=pending&order=asc&report=${report.id}`}>{t('reportNumber', { id: report.id })}</Link>
            <span className="text-sm text-gray-600">{format.relativeTime(new Date(report.createdAt))}</span>
          </li>)}</ul> : <p className="text-gray-500">{t('queueClear')}</p>}
    </div>
  </section>;
}
