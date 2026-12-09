'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { UserGroupIcon, ShieldCheckIcon, UserIcon } from '@heroicons/react/24/outline';
import ProtectedRoute from '@/components/ProtectedRoute';
import { authAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import Card, { StatsCard } from '@/components/ui/Card';
import { useAsyncData } from '@/hooks/useAsyncData';
import AdminQueues from '@/components/admin/AdminQueues';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminLayout from '@/components/admin/AdminLayout';
import { getVisibleAdminNavItems } from '@/components/admin/adminNav';

const shortcutPaths = ['/admin/users', '/admin/articles', '/admin/communications'];

function AdminDashboardContent() {
  const t = useTranslations('adminWorkspace');
  const tAdmin = useTranslations('admin');
  const tRegional = useTranslations('regionalAdmin');
  const { user } = useAuth();
  const quickActions = getVisibleAdminNavItems(user?.role).filter(({ href }) => shortcutPaths.includes(href));
  const [userStats, setUserStats] = useState({
    total: 0,
    byRole: {
      admin: 0,
      regional_admin: 0,
      moderator: 0,
      editor: 0,
      viewer: 0,
    },
  });

  const { loading: statsLoading, error: statsError, refetch: retryStats } = useAsyncData(
    async () => {
      const response = await authAPI.getAdminUsers({ page: 1, limit: 1 });
      if (response.success && response.data?.stats) {
        return response.data.stats;
      }
      throw new Error(t('unavailable'));
    },
    [],
    {
      initialData: null,
      transform: (s) => {
        if (s) setUserStats(s);
        return s;
      },
    }
  );

  return (
    <AdminLayout>
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <AdminHeader title={tAdmin('title')} />

          {/* Welcome Message */}
          <Card className="mb-8">
            <h2 className="text-xl font-semibold mb-2">{tAdmin('welcome', { username: user?.username || '' })}</h2>
            <p className="text-gray-600">
              {tAdmin('role_access', {
                role: user?.role || '',
                permissions: user?.role === 'admin' ? tAdmin('role_admin_permissions') : tAdmin('role_moderator_permissions'),
              })}
            </p>
          </Card>

          <AdminQueues />

          {/* User Statistics Cards — linked to /admin/users */}
          {statsError && <p role="alert" className="mb-3 text-red-700">{t('unavailable')} <button onClick={retryStats} className="underline">{t('retry')}</button></p>}
          {statsLoading && <p role="status">{t('loading')}</p>}
          <Link href="/admin/users" className="block mb-8 group">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-6">
              <StatsCard
                title={tAdmin('total_users')}
                value={statsLoading || statsError ? '—' : userStats.total}
                icon={UserGroupIcon}
              />
              <StatsCard
                title={tAdmin('admins')}
                value={statsLoading || statsError ? '—' : userStats.byRole.admin}
                icon={ShieldCheckIcon}
              />
              <StatsCard
                title={tRegional('regionalAdmins')}
                value={statsLoading || statsError ? '—' : userStats.byRole.regional_admin || 0}
                icon={ShieldCheckIcon}
              />
              <StatsCard
                title={tAdmin('moderators')}
                value={statsLoading || statsError ? '—' : userStats.byRole.moderator}
                icon={UserIcon}
              />
              <StatsCard
                title={tAdmin('editors')}
                value={statsLoading || statsError ? '—' : userStats.byRole.editor}
                icon={UserIcon}
              />
              <StatsCard
                title={tAdmin('viewers')}
                value={statsLoading || statsError ? '—' : userStats.byRole.viewer}
                icon={UserIcon}
              />
            </div>
          </Link>

          {/* Quick Actions */}
          <Card className="mb-8">
            <h2 className="text-xl font-semibold mb-4">{tAdmin('quick_actions')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
