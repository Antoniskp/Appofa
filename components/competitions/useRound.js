import { useEffect } from 'react';
import { useAsyncData } from '@/hooks/useAsyncData';
import { apiRequest } from '@/lib/api/client';

export function useRound(path) {
  const result = useAsyncData(() => apiRequest('/api/competitions/' + path), [path]);
  const { refetch } = result;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) refetch(); };
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refetch]);
  return result;
}
