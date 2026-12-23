'use client';

import { useEffect, useRef } from 'react';

// Ask the server for the next eligible stories when a visible slot expires.
export function useNewsExpiry(articles, refresh) {
  const callback = useRef(refresh);
  useEffect(() => { callback.current = refresh; });
  const expiry = Math.min(...articles.filter(article => article.newsPlacement)
    .map(article => Date.parse(article.priorityUntil)).filter(Number.isFinite));
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(() => callback.current(), Math.max(1000, expiry - Date.now() + 500));
    return () => clearTimeout(timer);
  }, [expiry]);
}
