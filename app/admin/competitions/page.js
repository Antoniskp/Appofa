'use client';

import ProtectedRoute from '@/components/ProtectedRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import Competition from '@/components/competitions/Competition';

export default function AdminCompetitionsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AdminLayout><Competition admin /></AdminLayout>
    </ProtectedRoute>
  );
}
