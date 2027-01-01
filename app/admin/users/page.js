'use client';

import { useAdminQueryState } from '@/hooks/useAdminQueryState';

import { useState, useEffect } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { TrashIcon, ShieldCheckIcon, UserGroupIcon, ShieldExclamationIcon, UserIcon } from '@heroicons/react/24/outline';
import ProtectedRoute from '@/components/ProtectedRoute';
import { authAPI, civicQuestionAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { StatsCard } from '@/components/ui/Card';
import Modal, { ConfirmDialog } from '@/components/ui/Modal';
import Tooltip from '@/components/ui/Tooltip';
import { TooltipIconButton } from '@/components/ui/Tooltip';
import Pagination from '@/components/ui/Pagination';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';

const USERS_PER_PAGE = 20;

function AdminUsersContent() {
  const t = useTranslations('adminUsers');
  const tRegional = useTranslations('regionalAdmin');
  const format = useFormatter();
  const tConsultations = useTranslations('consultations');
  const tVoting = useTranslations('democracy');
  const { user } = useAuth();
  const { addToast } = useToast();

  // Filters
  const [userId, setUserId] = useAdminQueryState('userId', 0);
  const [searchQuery, setSearchQuery] = useAdminQueryState('search', '');
  const [searchInput, setSearchInput] = useState(searchQuery);
  useEffect(() => setSearchInput(searchQuery), [searchQuery]);
  const [roleFilter, setRoleFilter] = useAdminQueryState('role', '');
  const [verifiedFilter, setVerifiedFilter] = useAdminQueryState('verified', '');
  const [placeholderFilter, setPlaceholderFilter] = useAdminQueryState('placeholder', 'false');
  const [page, setPage] = useAdminQueryState('page', 1);

  // Dialogs
  const [roleChange, setRoleChange] = useState(null);
  const [updatingRole, setUpdatingRole] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [verifyingUserId, setVerifyingUserId] = useState(null);
  const [updatingPublisherId, setUpdatingPublisherId] = useState(null);
  const [votingTarget, setVotingTarget] = useState(null);
  const [updatingVotingId, setUpdatingVotingId] = useState(null);

  // Fetch users with server-side pagination and filtering
  const { data: usersData, loading, error, refetch } = useAsyncData(
    async () => {
      const params = { page, limit: USERS_PER_PAGE };
      if (userId) params.userId = userId;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (roleFilter) params.role = roleFilter;
      if (verifiedFilter) params.verified = verifiedFilter;
      params.placeholder = placeholderFilter;
      const response = await authAPI.getAdminUsers(params);
      if (response.success) {
        return response.data;
      }
      throw new Error(response.message || t('loadFailed'));
    },
    [page, userId, searchQuery, roleFilter, verifiedFilter, placeholderFilter],
    {
      initialData: { users: [], stats: null, pagination: { currentPage: 1, totalPages: 1, totalItems: 0 } },
    }
  );

  const users = usersData?.users || [];
  const stats = usersData?.stats || { total: 0, byRole: {} };
  const pagination = usersData?.pagination || { currentPage: 1, totalPages: 1, totalItems: 0 };

  // Handle search submit (debounced by Enter or button)
  const handleSearch = (e) => {
    e?.preventDefault?.();
    setUserId(0);
    setSearchQuery(searchInput);
    setPage(1);
  };

  function requestRoleChange(target, role) {
    if (target.role === role) return;
    if (role === 'moderator') {
      addToast(t('manageModeratorAtLocation'), { type: 'info' });
      return;
    }
    setRoleChange({ target, role });
  }

  async function confirmRoleChange() {
    if (!roleChange || updatingRole) return;
    setUpdatingRole(true);
    try {
      await authAPI.updateUserRole(roleChange.target.id, roleChange.role);
      await refetch();
      addToast(t('roleSaved'), { type: 'success' });
      setRoleChange(null);
    } catch (error) {
      addToast(t('roleFailed', { error: error.message }), { type: 'error' });
    } finally {
      setUpdatingRole(false);
    }
  }

  // Verify user
  const handleVerifyUser = async (targetUser, isVerified) => {
    setVerifyingUserId(targetUser.id);
    try {
      const response = await authAPI.verifyUser(targetUser.id, isVerified);
      if (response.success) {
        addToast(isVerified ? t('verifiedSaved') : t('verificationRemoved'), { type: 'success' });
        await refetch();
      }
    } catch (error) {
      addToast(t('verificationFailed', { error: error.message }), { type: 'error' });
    } finally {
      setVerifyingUserId(null);
    }
  };

  const canVerifyUser = () => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    // Moderator can verify users if they have any location assignment
    if (user.role === 'moderator') return true;
    return false;
  };

  async function updatePublisher(targetId, name) {
    setUpdatingPublisherId(targetId);
    try {
      await civicQuestionAPI.setConsultationPublisher(targetId, name);
      await refetch();
      addToast(tConsultations('accessSaved'), { type: 'success' });
    } catch (error) {
      addToast(error.message, { type: 'error' });
    } finally {
      setUpdatingPublisherId(null);
    }
  }

  async function updatePollVoting() {
    if (!votingTarget) return;
    const { id, pollVotingBlocked } = votingTarget;
    setUpdatingVotingId(id);
    try {
      await authAPI.setPollVotingRestriction(id, !pollVotingBlocked);
      await refetch();
      addToast(tVoting(pollVotingBlocked ? 'votingRestored' : 'votingSuspended'), { type: 'success' });
    } catch {
      addToast(tVoting('votingUpdateFailed'), { type: 'error' });
    } finally {
      setUpdatingVotingId(null);
    }
  }

  // Delete user
  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      await authAPI.adminDeleteUser(deleteTarget.id);
      await refetch();
      addToast(t('deleteSaved'), { type: 'success' });
    } catch (error) {
      addToast(t('deleteFailed', { error: error.message }), { type: 'error' });
    } finally {
      setDeleteDialogOpen(false);
      setDeleteTarget(null);
    }
  };


  return (
    <AdminLayout>
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container">
          <AdminHeader title={t('title')} subtitle={error ? t('loadFailed') : loading ? t('loading') : t(placeholderFilter === 'false' ? 'userMatches' : 'profileMatches', { count: pagination.totalItems })} />

          {/* Stats Cards */}
          {!loading && !error && stats?.byRole && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-4 mb-6">
              <StatsCard title={t(placeholderFilter === 'false' ? 'registered' : 'profiles')} value={stats.total || 0} icon={UserGroupIcon} />
              <StatsCard title={t('admins')} value={stats.byRole.admin || 0} icon={ShieldCheckIcon} />
              <StatsCard title={tRegional('regionalAdmins')} value={stats.byRole.regional_admin || 0} icon={ShieldCheckIcon} />
              <StatsCard title={t('candidates')} value={stats.byRole.candidate || 0} icon={UserIcon} />
              <StatsCard title={t('moderators')} value={stats.byRole.moderator || 0} icon={ShieldExclamationIcon} />
              <StatsCard title={t('editors')} value={stats.byRole.editor || 0} icon={UserIcon} />
              <StatsCard title={t('viewers')} value={stats.byRole.viewer || 0} icon={UserIcon} />
            </div>
          )}

          {/* Filters */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
            <form onSubmit={handleSearch} className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="userSearch" className="block text-xs font-medium text-gray-500 mb-1">{t('search')}</label>
                <input
                  id="userSearch"
                  type="text"
                  placeholder={t('searchPlaceholder')}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label htmlFor="roleFilter" className="block text-xs font-medium text-gray-500 mb-1">{t('role')}</label>
                <select
                  id="roleFilter"
                  value={roleFilter}
                  onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
                  className="max-w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">{t('all')}</option>
                  <option value="candidate">{t('roles.candidate')}</option>
                  <option value="admin">{t('roles.admin')}</option>
                  <option value="regional_admin">{t('roles.regional_admin')}</option>
                  <option value="moderator">{t('roles.moderator')}</option>
                  <option value="editor">{t('roles.editor')}</option>
                  <option value="viewer">{t('roles.viewer')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="verifiedFilter" className="block text-xs font-medium text-gray-500 mb-1">{t('verification')}</label>
                <select
                  id="verifiedFilter"
                  value={verifiedFilter}
                  onChange={(e) => { setVerifiedFilter(e.target.value); setPage(1); }}
                  className="max-w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">{t('all')}</option>
                  <option value="true">{t('verified')}</option>
                  <option value="false">{t('unverified')}</option>
                </select>
              </div>
              <div className="min-w-0 w-full sm:w-auto">
                <label htmlFor="placeholderFilter" className="block text-xs font-medium text-gray-500 mb-1">{t('type')}</label>
                <select
                  id="placeholderFilter"
                  value={placeholderFilter}
                  onChange={(e) => { setPlaceholderFilter(e.target.value); setPage(1); }}
                  className="max-w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="false">{t('registered')}</option>
                  <option value="true">{t('placeholderProfiles')}</option>
                  <option value="all">{t('allProfiles')}</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
              >
                {t('search')}
              </button>
              {(userId > 0 || searchQuery || roleFilter || verifiedFilter || placeholderFilter !== 'false') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setUserId(0);
                    setSearchQuery('');
                    setRoleFilter('');
                    setVerifiedFilter('');
                    setPlaceholderFilter('false');
                    setPage(1);
                  }}
                  className="px-4 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-200 transition-colors"
                >
                  {t('clear')}
                </button>
              )}
            </form>
          </div>

          <p className="mb-4 text-sm text-gray-500">{t('registeredHelp')}</p>
          {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error} <button type="button" className="ml-2 underline" onClick={refetch}>{t('retry')}</button></div>}
          {/* Users Table */}
          {loading && <SkeletonLoader count={5} type="card" />}

          {!loading && !error && users.length === 0 && (
            <div className="text-center py-12 text-gray-500 bg-white rounded-xl shadow-sm border border-gray-200">
              {t('empty')}
            </div>
          )}

          {!loading && !error && users.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('user')}</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('status')}</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Email</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('role')}</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('moderatorAssignments')}</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('location')}</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">{t('joined')}</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wide">{t('actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-gray-50">
                        {/* Username + Name */}
                        <td className="px-4 py-3">
                          <Link href={`/users/${encodeURIComponent(u.username)}`} className="font-medium text-gray-900 hover:text-blue-600">
                            {u.username}
                          </Link>
                          <p className="text-xs text-gray-400">
                            {[u.firstNameNative, u.lastNameNative].filter(Boolean).join(' ') || '—'}
                          </p>
                          {u.claimStatus !== null && u.claimStatus !== undefined && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-600 mt-0.5">
                              {u.claimStatus === 'unclaimed' ? t('claimUnclaimed') : u.claimStatus === 'pending' ? t('claimPending') : t('claimClaimed')}
                            </span>
                          )}
                          {user?.role === 'admin' && u.claimStatus === null && u.isVerified && (
                            <details className="mt-2 min-w-44 text-xs">
                              <summary className="cursor-pointer font-medium text-[var(--brand)]">{tConsultations(u.parliamentaryPublisherName ? 'publisherEnabled' : 'publisherAccess')}</summary>
                              <p className="mt-2 text-gray-600">{tConsultations('publisherInstructions')}</p>
                              <form key={u.parliamentaryPublisherName || 'new'} className="mt-2 space-y-2" onSubmit={event => {
                                event.preventDefault();
                                updatePublisher(u.id, new FormData(event.currentTarget).get('name'));
                              }}>
                                <label className="block">{tConsultations('publisherName')}
                                  <input name="name" defaultValue={u.parliamentaryPublisherName || ''} required minLength={2} maxLength={200} className="mt-1 block w-full rounded border p-1.5" />
                                </label>
                                <button disabled={updatingPublisherId !== null} className="rounded bg-[var(--brand)] px-2 py-1.5 font-semibold text-white disabled:opacity-50">{tConsultations('saveAccess')}</button>
                                {u.parliamentaryPublisherName && <button type="button" disabled={updatingPublisherId !== null} onClick={() => updatePublisher(u.id, null)} className="ml-2 py-1.5 text-red-700 underline disabled:opacity-50">{tConsultations('revokeAccess')}</button>}
                              </form>
                            </details>
                          )}
                        </td>

                        {/* Verified status */}
                        <td className="px-4 py-3">
                          {canVerifyUser() ? (
                            !u.isVerified && u.verificationBlockers?.length ? (
                              <div className="min-w-36 text-xs text-amber-800">
                                <ul className="list-disc space-y-1 pl-4">
                                  {u.verificationBlockers.map(code => <li key={code}>{t(`requirements.${code}`)}</li>)}
                                </ul>
                                {user.role === 'admin' && u.claimStatus === null && (
                                  <div className="mt-1 flex flex-col gap-1 text-blue-700 underline">
                                    {u.verificationBlockers.includes('PREREQ_LOCATION_MISSING') && (
                                      <Link href={`/admin/newsletter/campaigns/new?template=profile_location_el&recipientUserId=${u.id}`}>{t('locationReminder')}</Link>
                                    )}
                                    <Link href={`/admin/newsletter/campaigns/new?recipientUserId=${u.id}`}>{t('emailUser')}</Link>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <button
                                onClick={() => handleVerifyUser(u, !u.isVerified)}
                                disabled={verifyingUserId !== null}
                                className={`px-2 py-1 text-xs rounded border transition ${
                                  u.isVerified
                                    ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
                                    : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
                                } disabled:opacity-50 disabled:cursor-not-allowed`}
                              >
                                {verifyingUserId === u.id
                                  ? '...'
                                  : u.isVerified ? t('verifiedMark') : t('verifyAction')}
                              </button>
                            )
                          ) : (
                            <span className={`text-xs ${u.isVerified ? 'text-blue-600' : 'text-gray-400'}`}>
                              {u.isVerified ? t('verifiedMark') : '—'}
                            </span>
                          )}
                        </td>

                        {/* Email */}
                        <td className="px-4 py-3 text-sm text-gray-600">{u.email}</td>

                        {/* Role */}
                        <td className="px-4 py-3">
                          <Tooltip content={t('roleChange')} position="top">
                            <select
                              value={u.role}
                              aria-label={t('roleFor', { name: u.username })}
                              disabled={updatingRole || user?.role !== 'admin'}
                              onChange={(e) => requestRoleChange(u, e.target.value)}
                              className="border border-gray-300 rounded px-2 py-1 text-sm"
                            >
                              <option value="viewer">{t('roles.viewer')}</option>
                              <option value="editor">{t('roles.editor')}</option>
                              <option value="moderator">{t('roles.moderator')}</option>
                              <option value="admin">{t('roles.admin')}</option>
                              {u.role === 'candidate' && <option value="candidate" disabled>{t('roles.candidate')}</option>}
                              {u.role === 'regional_admin' && <option value="regional_admin" disabled>{t('roles.regional_admin')}</option>}
                            </select>
                          </Tooltip>
                        </td>

                        {/* Location assignments */}
                        <td className="px-4 py-3">
                          {['moderator', 'regional_admin'].includes(u.role) ? (
                            <div className="flex flex-wrap gap-1">
                              {(u.locationRoleAssignments || [])
                                .filter((a) => a.roleKey === u.role)
                                .map((a) => (
                                  <Link
                                    key={a.id}
                                    href={`/locations/${a.location?.slug || a.locationId}`}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                                    title={u.role === 'moderator' ? t('manageAtLocation') : undefined}
                                  >
                                    {a.location?.name || `#${a.locationId}`}
                                  </Link>
                                ))}
                              {!u.locationRoleAssignments?.some((a) => a.roleKey === u.role) && (
                                <span className="text-xs text-amber-600 italic">{t('noLocation')}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </td>

                        {/* Home Location */}
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {u.homeLocation?.name || '—'}
                        </td>

                        {/* Created */}
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {format.dateTime(new Date(u.createdAt), { dateStyle: 'medium' })}
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3 text-right">
                          {user?.role === 'admin' && u.claimStatus === null && <div className="mb-2 flex flex-col items-end gap-1 text-xs font-medium text-blue-700">
                            {(u.isVerified || !u.verificationBlockers?.length) && <Link href={`/admin/newsletter/campaigns/new?recipientUserId=${u.id}`}>{t('emailUser')}</Link>}
                            {u.pollVotingBlocked && <span className="text-red-700">{tVoting('votingSuspended')}</span>}
                            <button type="button" className="underline disabled:opacity-50" disabled={updatingVotingId !== null} onClick={() => setVotingTarget(u)}>
                              {tVoting(u.pollVotingBlocked ? 'restoreVoting' : 'suspendVoting')}
                            </button>
                          </div>}
                          {user?.role === 'admin' && u.role !== 'admin' && u.id !== user?.id && u.claimStatus === null && (
                            <TooltipIconButton
                              icon={TrashIcon}
                              tooltip={t('deleteTitle')}
                              onClick={() => {
                                setDeleteTarget(u);
                                setDeleteDialogOpen(true);
                              }}
                              variant="danger"
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="mt-6">
              <Pagination
                currentPage={pagination.currentPage}
                totalPages={pagination.totalPages}
                onPageChange={(p) => setPage(p)}
                onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              />
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={Boolean(roleChange)}
        onClose={() => !updatingRole && setRoleChange(null)}
        title={t('roleChange')}
        size="sm"
        footer={<>
          <button type="button" disabled={updatingRole} onClick={() => setRoleChange(null)} className="rounded border px-4 py-2">{t('cancel')}</button>
          <button type="button" disabled={updatingRole} onClick={confirmRoleChange} className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{t(updatingRole ? 'saving' : 'confirmRoleAction')}</button>
        </>}
      >
        {roleChange && <p>{t('confirmRole', { name: roleChange.target.username, from: t('roles.' + roleChange.target.role), to: t('roles.' + roleChange.role) })}</p>}
      </Modal>
      <ConfirmDialog
        isOpen={Boolean(votingTarget)}
        onClose={() => setVotingTarget(null)}
        onConfirm={updatePollVoting}
        title={tVoting(votingTarget?.pollVotingBlocked ? 'restoreVoting' : 'suspendVoting')}
        message={tVoting(votingTarget?.pollVotingBlocked ? 'confirmRestoreVoting' : 'confirmSuspendVoting', { username: votingTarget?.username || '' })}
        confirmText={tVoting(votingTarget?.pollVotingBlocked ? 'restoreVoting' : 'suspendVoting')}
        cancelText={tVoting('cancelVotingUpdate')}
        variant={votingTarget?.pollVotingBlocked ? 'primary' : 'warning'}
      />

      {/* Delete User Dialog */}
      <ConfirmDialog
        isOpen={deleteDialogOpen}
        onClose={() => { setDeleteDialogOpen(false); setDeleteTarget(null); }}
        onConfirm={handleDeleteUser}
        title={t('deleteTitle')}
        message={t('confirmDelete', { name: deleteTarget?.username || '' })}
        confirmText={t('delete')}
        cancelText={t('cancel')}
        variant="danger"
      />
    </AdminLayout>
  );
}

export default function AdminUsersPage() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'moderator']}>
      <AdminUsersContent />
    </ProtectedRoute>
  );
}
