'use client';

import { useEffect, useState } from 'react';

// Only the query identifies a result set. A retry repeats the failed page,
// keeping earlier pages and any extra marker included by a shared link.
export default function useMapData(key, load, { enabled = true, delay = 0 } = {}) {
  const [cursor, setCursor] = useState({ key, page: 1 });
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  if (cursor.key !== key) setCursor({ key, page: 1 });
  const page = cursor.key === key ? cursor.page : 1;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    async function fetchPage() {
      try {
        const response = await load(JSON.parse(key), page);
        if (!response?.success) throw new Error('Map unavailable');
        if (cancelled) return;
        setData(previous => {
          const earlier = page > 1 && previous?.key === key ? previous.items : [];
          const items = [...new Map([...earlier, ...response.items].map(item => [item.id, item])).values()];
          return { ...response, key, items };
        });
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const timer = delay ? setTimeout(fetchPage, delay) : undefined;
    if (!delay) fetchPage();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, delay, key, load, page, attempt]);

  const retry = () => setAttempt(value => value + 1);
  const refresh = () => { setCursor({ key, page: 1 }); retry(); };
  const hasMore = data?.key === key && page < data.pagination?.totalPages;
  const loadMore = () => {
    if (hasMore && !loading && !error) setCursor({ key, page: page + 1 });
  };
  return { data, setData, loading, error, retry, refresh, loadMore, hasMore };
}
