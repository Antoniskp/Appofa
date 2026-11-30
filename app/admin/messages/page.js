'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import Card from '@/components/ui/Card';
import Pagination from '@/components/ui/Pagination';
import { useAdminQueryState } from '@/hooks/useAdminQueryState';
import { useAsyncData } from '@/hooks/useAsyncData';
import { messageAPI } from '@/lib/api';
import { messagePageSize, messageStatuses, messageTypes } from '@/lib/adminMessages';
import { useToast } from '@/components/ToastProvider';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminReviewSort from '@/components/admin/AdminReviewSort';

const typeColors = {
  contact: 'bg-blue-100 text-blue-800',
  moderator_application: 'bg-purple-100 text-purple-800',
  general: 'bg-gray-100 text-gray-800',
  bug_report: 'bg-red-100 text-red-800',
  feature_request: 'bg-green-100 text-green-800',
};

function MessagesContent() {
  const t = useTranslations('adminMessages');
  const tw = useTranslations('adminWorkspace');
  const format = useFormatter();
  const { addToast } = useToast();
  const [type, setType] = useAdminQueryState('type', '', ['', ...messageTypes]);
  const [status, setStatus] = useAdminQueryState('status', '', ['', ...messageStatuses]);
  const [order, setOrder] = useAdminQueryState('order', 'desc', ['asc', 'desc']);
  const [page, setPage] = useAdminQueryState('page', 1);
  const [savingId, setSavingId] = useState(null);
  const query = useSearchParams().toString();

  const { data, loading, error, refetch } = useAsyncData(async () => {
    const response = await messageAPI.getAll({ type, status, order, limit: messagePageSize, offset: (page - 1) * messagePageSize });
    if (!response.success) throw new Error(t('loadFailed'));
    return response.data;
  }, [type, status, order, page]);

  async function changeStatus(id, nextStatus) {
    setSavingId(id);
    try {
      await messageAPI.updateStatus(id, nextStatus);
      addToast(t('statusSaved'), { type: 'success' });
      await refetch();
    } catch (error) {
      addToast(error.message || t('statusFailed'), { type: 'error' });
    } finally {
      setSavingId(null);
    }
  }

  return (
    <AdminLayout>
      <div className="mx-auto max-w-7xl p-4 sm:p-8">
        <AdminHeader title={t('title')} subtitle={t('subtitle')} />
        <Card className="mb-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium">
              {t('type')}
              <select value={type} onChange={event => setType(event.target.value)} className="min-h-10 rounded-md border border-gray-300 bg-white px-3">
                <option value="">{t('allTypes')}</option>
                {messageTypes.map(value => <option key={value} value={value}>{t('types.' + value)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              {t('status')}
              <select value={status} onChange={event => setStatus(event.target.value)} className="min-h-10 rounded-md border border-gray-300 bg-white px-3">
                <option value="">{t('allStatuses')}</option>
                {messageStatuses.map(value => <option key={value} value={value}>{t('statuses.' + value)}</option>)}
              </select>
            </label>
            <AdminReviewSort value={order} onChange={setOrder} />
          </div>
        </Card>
        <Card>
          {loading ? <p role="status" className="py-8 text-center text-gray-600">{tw('loading')}</p>
            : error ? <p role="alert" className="py-8 text-center text-red-800">{t('loadFailed')} <button className="underline" onClick={refetch}>{tw('retry')}</button></p>
              : !data?.messages.length ? <p className="py-8 text-center text-gray-600">{t('empty')}</p>
                : <ul className="space-y-4">
                  {data.messages.map(message => (
                    <li key={message.id} className="rounded-lg border border-gray-200 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Link href={'/admin/messages/' + message.id + (query ? '?' + query : '')} className="font-semibold text-blue-700 hover:underline">{message.subject}</Link>
                          <span className={'ml-2 rounded-full px-2 py-1 text-xs ' + (typeColors[message.type] || typeColors.general)}>
                            {messageTypes.includes(message.type) ? t('types.' + message.type) : message.type}
                          </span>
                          <p className="mt-1 text-sm text-gray-600">
                            {t('from', { sender: message.user ? message.user.username + ' (' + message.user.email + ')' : message.name + ' (' + message.email + ')' })}
                            {' · '}{format.dateTime(new Date(message.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        </div>
                        <select aria-label={t('statusFor', { subject: message.subject })} value={message.status} disabled={savingId !== null} onChange={event => changeStatus(message.id, event.target.value)} className="min-h-9 rounded border border-gray-300 bg-white px-2 text-sm">
                          {messageStatuses.map(value => <option key={value} value={value}>{t('statuses.' + value)}</option>)}
                        </select>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-gray-700">{message.message}</p>
                      {message.location && <p className="mt-2 text-sm text-gray-600">{t('location', { name: message.location.name })}</p>}
                      {message.response && <div className="mt-3 rounded bg-green-50 p-3 text-sm text-green-900">
                        <p className="font-semibold">{t('response')}</p>
                        <p>{message.response}</p>
                        {message.responder && message.respondedAt && <p className="mt-1 text-xs">{t('answeredBy', { name: message.responder.username })} {' · '}{format.dateTime(new Date(message.respondedAt), { dateStyle: 'medium' })}</p>}
                      </div>}
                    </li>
                  ))}
                </ul>}
        </Card>
        {!loading && !error && <>
          <p className="mt-4 text-sm text-gray-600">{t('total', { count: data?.pagination.total ?? 0 })}</p>
          <Pagination currentPage={page} totalPages={data?.pagination.totalPages ?? 0} onPageChange={setPage} />
          {page > 1 && page > (data?.pagination.totalPages ?? 0) && <button className="text-blue-700 underline" onClick={() => setPage(Math.max(1, data?.pagination.totalPages ?? 1))}>{t('lastPage')}</button>}
        </>}
      </div>
    </AdminLayout>
  );
}

export default function AdminMessagesPage() {
  return <ProtectedRoute allowedRoles={['admin', 'moderator']}><MessagesContent /></ProtectedRoute>;
}
