'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { UserGroupIcon, ShieldCheckIcon, UserIcon } from '@heroicons/react/24/outline';
import ProtectedRoute from '@/components/ProtectedRoute';
import { authAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import Card from '@/components/ui/Card';
import { useAsyncData } from '@/hooks/useAsyncData';
import LinkReviews from '@/components/admin/LinkReviews';
import AdminQueues from '@/components/admin/AdminQueues';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminLayout from '@/components/admin/AdminLayout';
import { getVisibleAdminNavItems } from '@/components/admin/adminNav';

const shortcutPaths = ['/admin/users', '/admin/articles', '/admin/communications', '/admin/status'];

function AdminDashboardContent() {
  const t = useTranslations('adminWorkspace');
  const tUsers = useTranslations('adminUsers');
  const tAdmin = useTranslations('admin');
  const tRegional = useTranslations('regionalAdmin');
  const { user } = useAuth();
  const quickActions = getVisibleAdminNavItems(user?.role).filter(({ href }) => shortcutPaths.includes(href));
  const format = useFormatter();
  const cards = [
    ['', tAdmin('total_users'), UserGroupIcon],
    ['admin', tAdmin('admins'), ShieldCheckIcon],
    ['regional_admin', tRegional('regionalAdmins'), ShieldCheckIcon],
    ['moderator', tAdmin('moderators'), UserIcon],
    ['editor', tAdmin('editors'), UserIcon],
    ['candidate', tUsers('candidates'), UserIcon],
    ['viewer', tAdmin('viewers'), UserIcon],
  ];
  const { data: userStats, loading: statsLoading, error: statsError, refetch: retryStats } = useAsyncData(
    async () => {
      const response = await authAPI.getAdminUsers({ page: 1, limit: 1 });
      if (response.success && (response.data?.stats || response.data?.pagination?.totalItems === 0)) {
        return { ...response.data.stats, latest: response.data.users?.[0]?.createdAt };
      }
      throw new Error(t('unavailable'));
    },
    [user?.id, user?.role],
    { initialData: null }
  );

  return (
    <AdminLayout>
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <AdminHeader title={tAdmin('title')} />

          <AdminQueues />
          <LinkReviews />
          <Link href="/moderator#declarations" className="mb-6 inline-block font-semibold text-blue-700 hover:underline">
            Έλεγχος δηλώσεων κατοίκων και ψηφοφόρων →
          </Link>

          <h2 className="mb-2 text-xl font-semibold">{t('nav.Users')}</h2>
          {!statsLoading && !statsError && userStats?.latest && (
            <p className="mb-3 text-sm text-gray-600">{t('latestRegistration', {
              date: format.dateTime(new Date(userStats.latest), { dateStyle: 'medium', timeZone: 'Europe/Athens' }),
            })}</p>
          )}
          {statsError && <p role="alert" className="mb-3 text-red-700">{t('unavailable')} <button onClick={retryStats} className="underline">{t('retry')}</button></p>}
          {statsLoading && <p role="status">{t('loading')}</p>}
          <div className="mb-8 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
            {cards.map(([role, label, Icon]) => {
              const count = role ? userStats?.byRole?.[role] : userStats?.total;
              return (
                <Link key={role} href={role ? `/admin/users?role=${role}` : '/admin/users'}
                  className="flex min-w-0 flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 hover:border-blue-400">
                  <span className="text-sm text-gray-700 [overflow-wrap:anywhere]">{label}</span>
                  <span className="mt-auto flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-2xl [overflow-wrap:anywhere]">
                      {statsLoading || statsError ? '—' : format.number(count ?? 0)}
                    </strong>
                    <Icon className="h-6 w-6 text-blue-700" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Quick Actions */}
          <Card className="mb-8">
            <h2 className="text-xl font-semibold mb-4">{tAdmin('quick_actions')}</h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4">
              {quickActions.map((action) => {
                const label = t(`nav.${action.label.replace(/[^a-zA-Z]/g, '')}`);
                const description = action.descriptionKey ? tAdmin(action.descriptionKey) : action.description;

                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="flex flex-col items-center gap-2 p-4 bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:shadow-md transition group"
                  >
                    <action.icon className="h-8 w-8 text-gray-500 group-hover:text-blue-600 transition" />
                    <span className="text-sm font-medium text-gray-700 group-hover:text-blue-600 text-center">{label}</span>
                    {description && (
                      <span className="text-xs text-gray-500 text-center">{description}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}

export default function AdminDashboard() {
  return (
    <ProtectedRoute allowedRoles={['admin', 'moderator']}>
      <AdminDashboardContent />
    </ProtectedRoute>
  );
}
