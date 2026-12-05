'use client';

import { useTranslations } from 'next-intl';
import { useAsyncData } from '@/hooks/useAsyncData';
import { articleAPI } from '@/lib/api/articles';
import ArticleCard from './ArticleCard';

export default function ProfileRelatedNews({ personId, organizationId, className = '' }) {
  const t = useTranslations('articles.newsLinks');
  const { data } = useAsyncData(async () => {
    const response = await articleAPI.getAll({ personId, organizationId, limit: 4, orderBy: 'publishedAt' });
    return { personId, organizationId, articles: response.data.articles };
  }, [personId, organizationId]);

  if (!data?.articles.length || data.personId !== personId || data.organizationId !== organizationId) return null;

  return (
    <section aria-labelledby="profile-related-news" className={`mt-6 rounded-lg border border-gray-200 bg-white p-4 sm:p-6 ${className}`}>
      <h2 id="profile-related-news" className="mb-4 text-xl font-bold text-gray-900">{t('relatedNews')}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {data.articles.map((article) => (
          <ArticleCard key={article.id} article={article} imageSizes="(max-width: 639px) 100vw, 50vw" />
        ))}
      </div>
    </section>
  );
}
