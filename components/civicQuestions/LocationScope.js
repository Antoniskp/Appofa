'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { locationAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';

export function locationSource(location) {
  if (location?.type === 'municipality') return 'municipal_council';
  if (location?.type === 'prefecture') return 'regional_council';
  if (location?.type === 'country') return 'parliament';
  return 'other';
}

function ResolveLocation({ id, children }) {
  const t = useTranslations('civicQuestions.list');
  const { data, loading, error, refetch } = useAsyncData(
    () => locationAPI.getById(id), [id],
  );
  if (loading) return <p role="status" className="app-container py-8">{t('loading')}</p>;
  if (error || !data?.location) return (
    <div role="alert" className="app-container space-x-4 py-8">
      <span>{t('error_title')}</span>
      <button type="button" className="underline" onClick={() => refetch()}>{t('retry')}</button>
      <Link href="/civic-questions" className="underline">{t('show_all')}</Link>
    </div>
  );
  return children(data.location);
}

function ScopeParams({ children }) {
  const params = useSearchParams();
  const id = params?.get('locationId') || (params?.get('scope') === 'ithaca' ? 'ithaca' : null);
  const status = params?.get('status') === 'closed' ? 'closed' : 'open';
  if (!id) return children(null, status);
  return <ResolveLocation key={id} id={id === 'ithaca' ? id : Number(id) || 0}>{location => children(location, status)}</ResolveLocation>;
}

export default function LocationScope({ children }) {
  const t = useTranslations('civicQuestions.list');
  return (
    <Suspense fallback={<p role="status" className="app-container py-8">{t('loading')}</p>}>
      <ScopeParams>{children}</ScopeParams>
    </Suspense>
  );
}
