'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminTable from '@/components/admin/AdminTable';
import Pagination from '@/components/ui/Pagination';
import { useAdminQueryState } from '@/hooks/useAdminQueryState';
import { useAsyncData } from '@/hooks/useAsyncData';
import { adminAPI } from '@/lib/api';

const actions = ['role_changed', 'location_role_granted', 'location_role_revoked', 'voting_restriction', 'removal_reviewed', 'account_removed', 'profile_removed', 'article_removed', 'comment_removed', 'broadcast_sent'];

function ActivityLog() {
  const t = useTranslations('adminActivity');
  const format = useFormatter();
  const [action, setAction] = useAdminQueryState('action', '', ['', ...actions]);
  const [q, setQuery] = useAdminQueryState('q', '');
  const [page, setPage] = useAdminQueryState('page', 1);
  const [search, setSearch] = useState({ query: q, draft: q });
  const { data, error, loading, refetch } = useAsyncData(async () => (await adminAPI.getActivity({ action, q, page })).data, [action, q, page]);

  const describe = ({ action, details }) => {
    switch (action) {
      case 'role_changed': {
        const change = t('roleChange', { from: t(`roles.${details.previousRole}`), to: t(`roles.${details.role}`) });
        return details.locationId ? t('withLocation', { change, id: details.locationId }) : change;
      }
      case 'voting_restriction': return t(details.blocked ? 'blocked' : 'restored');
      case 'location_role_granted':
      case 'location_role_revoked': return t('locationAssignment', { id: details.locationId, role: t(`roles.${details.roleKey}`) });
      case 'removal_reviewed': return t('statusChange', { from: t(`statuses.${details.previousStatus}`), to: t(`statuses.${details.status}`) });
      case 'broadcast_sent': return t('sent', { count: details.count, audience: details.targetRole ? t(`roles.${details.targetRole}`) : t('allUsers') });
      default: return '—';
    }
  };

  const columns = [
    { key: 'createdAt', label: t('when'), render: row => format.dateTime(new Date(row.createdAt), { dateStyle: 'medium', timeStyle: 'short' }) },
    { key: 'actor', label: t('actor'), render: row => row.actorUsername ? t('actorName', { name: row.actorUsername, id: row.actorId }) : '#' + row.actorId },
    { key: 'action', label: t('action'), render: row => actions.includes(row.action) ? t(`actions.${row.action}`) : row.action },
    { key: 'targetId', label: t('target'), render: row => row.targetId ? '#' + row.targetId : '—' },
    { key: 'details', label: t('change'), render: describe },
  ];

  return <AdminLayout>
    <div className="mx-auto max-w-7xl p-4 sm:p-8">
      <AdminHeader title={t('title')} subtitle={t('subtitle')} />
      <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setQuery((new FormData(event.currentTarget).get('q') || '').trim()); }}>
        <label className="grid gap-1 text-sm font-medium">
          {t('searchLabel')}
          <input name="q" maxLength={100} value={search.query === q ? search.draft : q} onChange={event => setSearch({ query: q, draft: event.target.value })} className="min-h-10 rounded-md border border-gray-300 px-3" />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t('action')}
          <select value={action} onChange={event => setAction(event.target.value)} className="min-h-10 rounded-md border border-gray-300 bg-white px-3">
            <option value="">{t('allActions')}</option>
            {actions.map(value => <option key={value} value={value}>{t(`actions.${value}`)}</option>)}
          </select>
        </label>
        <button type="submit" className="min-h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white">{t('search')}</button>
        {q && <button type="button" onClick={() => { setSearch({ query: '', draft: '' }); setQuery(''); }} className="min-h-10 px-3 text-sm text-blue-700 underline">{t('clear')}</button>}
      </form>
      {error ? <p role="alert">{t('loadFailed')} <button className="text-blue-700 underline" onClick={refetch}>{t('retry')}</button></p>
        : <AdminTable columns={columns} data={data?.items ?? []} loading={loading} emptyMessage={t('empty')} />}
      {!error && !loading && <Pagination currentPage={page} totalPages={data?.pagination.totalPages ?? 0} onPageChange={setPage} />}
    </div>
  </AdminLayout>;
}

export default function AdminActivityPage() {
  return <ProtectedRoute allowedRoles={['admin']}><ActivityLog /></ProtectedRoute>;
}
