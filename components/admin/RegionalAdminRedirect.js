'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export default function RegionalAdminRedirect({ children }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const needsRedirect = user?.role === 'regional_admin' && pathname !== '/admin/regional';

  useEffect(() => {
    if (needsRedirect) router.replace('/admin/regional');
  }, [needsRedirect, router]);

  return loading || needsRedirect ? null : children;
}
