'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { editorialPath } from '@/lib/utils/editorialPath';
import { useAsyncData } from '@/hooks/useAsyncData';
import { articleAPI } from '@/lib/api/articles';
import ArticleCard from './ArticleCard';

export default function ProfileRelatedNews({ personId, organizationId, className = '', compact = false }) {
  const t = useTranslations('articles.newsLinks');
  const format = useFormatter();
  const { data } = useAsyncData(async () => {
    const response = await articleAPI.getAll({ personId, organizationId, limit: 4, orderBy: 'publishedAt' });
    return { personId, organizationId, articles: response.data.articles };
  }, [personId, organizationId]);

  if (!data?.articles.length || data.personId !== personId || data.organizationId !== organizationId) return null;

  if (compact) {
    return (
      <aside aria-labelledby="profile-related-news" className="min-w-0 border-t border-brand-border pt-5 [overflow-wrap:anywhere] lg:w-[32%] lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
        <h2 id="profile-related-news" className="text-xl font-semibold">{t('relatedNews')}</h2>
        <ul className="divide-y divide-brand-border">
          {data.articles.map(article => {
            const date = article.publishedAt || article.createdAt;
            return (
              <li key={article.id} className="py-4 last:pb-0">
                {article.category && <p className="mb-1 text-xs font-semibold text-copper">{article.category}</p>}
                <Link href={editorialPath(article)} className="block font-semibold leading-snug hover:text-copper hover:underline">
                  {article.title}
                </Link>
                {date && (
                  <time dateTime={date} className="mt-1.5 block text-xs text-stone-600">
                    {format.dateTime(new Date(date), { dateStyle: 'medium' })}
                  </time>
                )}
              </li>
            );
          })}
        </ul>
      </aside>
    );
  }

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
