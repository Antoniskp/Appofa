'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { positionAPI } from '@/lib/api/positions';
import { useAuth } from '@/lib/auth-context';
import { PositionCard } from '@/components/positions/PositionsPanel';
import CommentsThread from '@/components/comments/CommentsThread';

export default function PositionDetailClient({ id, initialRow }) {
  const { user, loading } = useAuth();
  const t = useTranslations('positions');
  const locale = useLocale();
  const [row, setRow] = useState(initialRow);
  const [error, setError] = useState('');
  useEffect(() => {
    if (loading) return;
    if (initialRow && !user) {
      setRow(initialRow);
      setError('');
      return;
    }
    let current = true;
    setRow(initialRow); setError('');
    positionAPI.detail(id).then(({ data }) => { if (current) setRow(data); })
      .catch(err => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [id, initialRow, user, loading]);
  const vote = async (revisionId, value) => {
    const { data } = await positionAPI.vote(revisionId, value);
    setRow(previous => previous?.id === revisionId ? { ...previous, support: data.support, oppose: data.oppose, unsure: data.unsure, myVote: data.value } : previous);
  };
  return <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
    {error ? <p role="alert">{error}</p> : !row ? <p role="status">{t('loading')}</p> : <>
      <Link className="text-sm text-blue-700 underline" href="/positions">← {t('public_heading')}</Link>
      <PositionCard key={row.id} detail row={row} user={user} metadata={{}} onVote={vote} t={t}
        categoryName={category => t.has('categories.' + category.slug) ? t('categories.' + category.slug) : category.name}
        formatDate={value => new Date(value).toLocaleDateString(locale)} />
      <CommentsThread entityType="position" entityId={row.positionId} />
    </>}
  </div>;
}
