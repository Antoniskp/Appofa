'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { locationAPI } from '@/lib/api';
import { MunicipalUpdates } from '@/components/locations/LocationTabs';

export default function UpdatesArchive({ slug, filter, page }) {
  const router = useRouter();
  const t = useTranslations('municipality');
  const common = useTranslations('common');
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const base = `/locations/${encodeURIComponent(slug)}`;
  const href = (tab, number) => `${base}/updates?filter=${tab}&page=${number}`;

  useEffect(() => {
    let active = true;
    async function load() {
      const { location } = await locationAPI.getById(encodeURIComponent(slug));
      if (!active) return;
      const result = await locationAPI.getLocationEntities(location.id, {
        entity_type: 'article', updates: 'archive', filter, page,
      });
      if (!result.success) throw new Error(result.message);
      if (active) setData({ ...result, location });
    }
    load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [slug, filter, page]);

  if (!data) return <p className="p-8 text-center" role="status">{error ? common('error') : common('loading')}</p>;
  const { location, articles, updateCounts, updateLimit } = data;
  const pages = Math.ceil(updateCounts[filter] / updateLimit);
  return (
    <div className="app-container py-8">
      <Link href={`${base}?updates=${filter}#location-updates`} className="text-sm font-semibold text-blue-700 hover:underline">
        ← {location.name_local || location.name}
      </Link>
      <h1 className="my-4 text-2xl font-bold">{t(`viewUpdates.${filter}`)} · {location.name_local || location.name}</h1>
      <MunicipalUpdates archive items={articles} counts={updateCounts} location={location}
        filter={filter} onChange={tab => router.push(href(tab, 1))} />
      {(pages > 1 || page > 1) && (
        <nav aria-label={t('updates')} className="flex items-center justify-center gap-5 text-sm font-semibold">
          {page > 1 && <Link className="py-3 text-blue-700" href={href(filter, Math.min(page - 1, pages || 1))}>← {t('previousUpdates')}</Link>}
          {page <= pages && <span>{page} / {pages}</span>}
          {page < pages && <Link className="py-3 text-blue-700" href={href(filter, page + 1)}>{t('nextUpdates')} →</Link>}
        </nav>
      )}
    </div>
  );
}
