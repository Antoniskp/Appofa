'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import ProtectedRoute from '@/components/ProtectedRoute';
import VideoPostForm from '@/components/articles/VideoPostForm';
import { topicAPI } from '@/lib/api';

const PUBLISHING_ROLES = ['admin', 'editor', 'moderator', 'viewer', 'candidate'];

function NewVideoContent({ topicSlug }) {
  const t = useTranslations();
  const [result, setResult] = useState(null);
  const topic = result?.topic;
  const topicHref = topic ? `/topics/${encodeURIComponent(topic.slug)}` : null;

  useEffect(() => {
    if (!topicSlug) return;
    let active = true;
    topicAPI.getBySlug(topicSlug)
      .then(({ topic }) => {
        if (active) setResult(topic ? { topic } : { error: 'notFound' });
      })
      .catch((error) => {
        if (active) setResult({ error: error.status === 404 ? 'notFound' : 'detailError' });
      });
    return () => { active = false; };
  }, [topicSlug]);

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
        <Link
          href={topicHref || (topicSlug ? '/topics' : '/')}
          className="mb-6 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          {topic?.name || (topicSlug ? t('topics.label') : t('nav.home_aria'))}
        </Link>

        <h1 className="mb-6 text-2xl font-bold text-gray-900">
          {topic ? t('topics.addVideoToTopic', { topic: topic.name }) : t('metadata.newVideo')}
        </h1>

        <div className="rounded-lg bg-white p-6 shadow">
          {result?.error ? (
            <p role="alert" className="text-sm text-red-700">{t(`topics.${result.error}`)}</p>
          ) : topicSlug && !topic ? (
            <p role="status" className="text-sm text-gray-600">{t('common.loading')}</p>
          ) : (
            <VideoPostForm topicTag={topic?.tagName || topic?.name} topicHref={topicHref} />
          )}
        </div>
      </div>
    </div>
  );
}

function NewVideoFromQuery() {
  const topicSlug = useSearchParams().get('topic') || '';
  return <NewVideoContent key={topicSlug} topicSlug={topicSlug} />;
}

export default function NewVideoPage() {
  return (
    <ProtectedRoute allowedRoles={PUBLISHING_ROLES}>
      <Suspense>
        <NewVideoFromQuery />
      </Suspense>
    </ProtectedRoute>
  );
}
