'use client';

import { useEffect, useState } from 'react';
import { articleAPI } from '@/lib/api';

export function useArticleCategoryCounts(type, videoKind) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    articleAPI.getCategoryCounts({ type, status: 'published', videoKind })
      .then(response => {
        if (active && response?.success) setResult({ type, videoKind, counts: response.data.counts });
      })
      .catch(() => {
        if (active) setResult(null);
      });
    return () => { active = false; };
  }, [type, videoKind]);

  return result && result.type === type && result.videoKind === videoKind ? result.counts : undefined;
}
