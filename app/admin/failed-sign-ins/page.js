'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminTable from '@/components/admin/AdminTable';
import Button from '@/components/ui/Button';
import { useAsyncData } from '@/hooks/useAsyncData';
import { apiRequest } from '@/lib/api/client';

function BurstList({ title, empty, children }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h3 className="font-semibold text-gray-900">{title}</h3>
      {children.length ? (
        <ul className="mt-3 divide-y divide-gray-100 text-sm text-gray-800">{children}</ul>
      ) : (
        <p className="mt-2 text-sm text-gray-600">{empty}</p>
      )}
    </section>
  );
}

function MaskedEmail({ maskedEmail, emailReference }) {
  return (
    <span>
      {maskedEmail ?? '—'}
      {emailReference && <span className="ms-2 font-mono text-xs text-gray-500">#{emailReference}</span>}
    </span>
  );
}

function FailedSignInsContent() {
  const t = useTranslations('adminFailedSignIns');
  const format = useFormatter();
  const [cursors, setCursors] = useState([null]);
  const before = cursors.at(-1);
  const { data, loading, error, refetch } = useAsyncData(
    () => apiRequest(`/api/admin/failed-sign-ins${before ? `?before=${before}` : ''}`, { cache: 'no-store' }),
    [before],
    { transform: (response) => response.data }
  );

  const columns = [
    {
      key: 'createdAt',
      header: t('time'),
      render: ({ createdAt }) => (
        <time dateTime={createdAt}>
          {format.dateTime(new Date(createdAt), { dateStyle: 'short', timeStyle: 'medium' })}
        </time>
      ),
    },
    { key: 'maskedEmail', header: t('email'), render: (entry) => <MaskedEmail {...entry} /> },
    { key: 'ip', header: t('ip'), render: ({ ip }) => ip ?? '—' },
    { key: 'method', header: t('method'), render: ({ method }) => t(`methods.${method}`) },
    {
      key: 'outcome',
      header: t('outcome'),
      render: ({ outcome }) => (
        <span className={outcome === 'rate_limited' ? 'font-medium text-amber-800' : 'text-gray-700'}>
          {t(`outcomes.${outcome}`)}
        </span>
      ),
    },
  ];
  const signals = data?.signals;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <AdminHeader title={t('title')} actionText={t('refresh')} onAction={refetch} />
      {!error && signals && (
        <section aria-labelledby="failed-sign-in-bursts">
          <h2 id="failed-sign-in-bursts" className="text-lg font-semibold text-gray-900">
            {t('bursts', { minutes: signals.minutes })}
          </h2>
          <p className="mb-3 mt-1 text-sm text-gray-600">{t('threshold', { count: signals.threshold })}</p>
          <div className="grid gap-3 lg:grid-cols-2">
            <BurstList title={t('byEmail')} empty={t('noBursts')}>
              {signals.byEmail.map((entry) => (
                <li key={`${entry.maskedEmail}-${entry.emailReference}`} className="flex flex-wrap justify-between gap-2 py-2">
                  <MaskedEmail {...entry} />
                  <span>{t('attemptCount', { count: entry.attempts })}</span>
                </li>
              ))}
            </BurstList>
            <BurstList title={t('byIp')} empty={t('noBursts')}>
              {signals.byIp.map(({ ip, attempts, addresses }) => (
                <li key={ip} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-mono break-all">{ip}</span>
                  <span>{t('ipCount', { attempts, addresses })}</span>
                </li>
              ))}
            </BurstList>
          </div>
        </section>
      )}

      <section aria-labelledby="failed-sign-in-history" aria-busy={loading}>
        <h2 id="failed-sign-in-history" className="text-lg font-semibold text-gray-900">{t('history')}</h2>
        {data && !error && <p className="mt-1 text-sm text-gray-600">{t('retention', { days: data.retentionDays })}</p>}
        <div className="mt-3">
          {error ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{t('loadError')}</p>
          ) : (
            <AdminTable columns={columns} data={data?.entries} loading={loading} emptyMessage={t('empty')} />
          )}
        </div>
        {(before || data?.nextBefore) && (
          <div className="mt-4 flex justify-end gap-2">
            <Button size="sm" variant="secondary" disabled={!before || loading} onClick={() => setCursors(cursors.slice(0, -1))}>
              {t('newer')}
            </Button>
            <Button size="sm" variant="secondary" disabled={!data?.nextBefore || loading || Boolean(error)} onClick={() => setCursors([...cursors, data.nextBefore])}>
              {t('older')}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminFailedSignInsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AdminLayout>
        <FailedSignInsContent />
      </AdminLayout>
    </ProtectedRoute>
  );
}
