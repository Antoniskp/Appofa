'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAsyncData } from '@/hooks/useAsyncData';
import { articleAPI } from '@/lib/api/articles';
import VideoThumbnailCard from './VideoThumbnailCard';

export default function ProfileRelatedVideos({ personId, organizationId }) {
  const t = useTranslations('articles.newsLinks');
  const profile = personId ? { personId } : { organizationId };
  const { data } = useAsyncData(async () => {
    const response = await articleAPI.getAll({
      ...profile, type: 'video', status: 'published', limit: 4, orderBy: 'publishedAt',
    });
    return response.data.articles;
  }, [personId, organizationId]);

  if (!data?.length) return null;

  return (
    <section aria-labelledby="profile-related-videos" className="mt-6 rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="profile-related-videos" className="text-xl font-bold text-gray-900">{t('relatedVideos')}</h2>
        <Link href={`/videos?${new URLSearchParams(profile)}`} className="text-sm font-medium text-blue-700 hover:underline">
          {t('viewVideos')}
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.map((article) => <VideoThumbnailCard key={article.id} article={article} />)}
      </div>
    </section>
  );
}
