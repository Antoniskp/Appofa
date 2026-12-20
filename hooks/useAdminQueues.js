'use client';

import { createContext, useContext, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useAsyncData } from './useAsyncData';
import { adminSummaryAPI } from '@/lib/api/adminSummary';

const AdminQueuesContext = createContext({ data: {}, loading: true });

export function useAdminQueues() {
  return useContext(AdminQueuesContext);
}

export function AdminQueuesProvider({ children }) {
  const { user } = useAuth();
  const role = user?.role;
  const result = useAsyncData(async () => {
    if (!['admin', 'moderator'].includes(role)) return {};
    return adminSummaryAPI.getQueues();
  }, [user?.id, role], { initialData: {} });
  const { refetch } = result;
  useEffect(() => {
    if (!['admin', 'moderator'].includes(role)) return undefined;
    const refresh = () => { if (!document.hidden) refetch(); };
    window.addEventListener('admin:queue-changed', refresh);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('admin:queue-changed', refresh);
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [role, refetch]);
  return <AdminQueuesContext.Provider value={result.error ? { ...result, data: {} } : result}>{children}</AdminQueuesContext.Provider>;
}
