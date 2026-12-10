'use client';

import { useState, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { articleAPI } from '@/lib/api';
import articleCategories from '@/config/articleCategories.json';
import { EditorialCardGrid, EditorialFeedHeader, EditorialFeedToolbar, EditorialFrontPage, editorialGrid } from '@/components/articles/EditorialFeed';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import { useInfiniteData } from '@/hooks/useInfiniteData';
import { useArticleCategoryCounts } from '@/hooks/useArticleCategoryCounts';
import { useAuth } from '@/lib/auth-context';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';
import LoadMoreTrigger from '@/components/ui/LoadMoreTrigger';
import { useRegisterAnalysisArticlePath } from '@/components/layout/AnalysisArticleNavigation';

function ArticleResults({ type, category, tag, search, locationId }) {
  const t = useTranslations('articles');
  const tCommon = useTranslations('common');
  const isAnalysis = type === 'analysis';
  const frontPage = !category && !tag && !search && !locationId;
  const errorTitle = t(isAnalysis ? 'analysis.error_loading' : 'error_loading');
  const { items, loading, initialLoading, error, hasMore, loadMore, reset } = useInfiniteData(async (page, limit) => {
    const filters = Object.fromEntries(Object.entries({ type, category, tag, search, locationId }).filter(([, value]) => value));
    const response = await articleAPI.getAll({ page, limit, status: 'published', ...filters });
    if (!response.success) throw new Error(response.message || errorTitle);
    return {
      items: response.data.articles,
      hasMore: page < response.data.pagination.totalPages,
    };
  }, 12);

  return (
    <div className="pt-6 sm:pt-8" aria-busy={initialLoading || loading}>
      {initialLoading && (
        <div className={`${editorialGrid} sm:[&>*]:col-span-3 lg:[&>*]:col-span-2`} role="status" aria-label={tCommon('loading')}>
          <SkeletonLoader type="card" count={3} />
        </div>
      )}
      {error && (
        <EmptyState type="error" title={errorTitle} description={error} action={{ text: tCommon('try_again'), onClick: reset }} />
      )}
      {!initialLoading && !error && items.length === 0 && (
        <EmptyState
          type="empty"
          title={t(isAnalysis ? 'analysis.no_results' : 'no_articles_found')}
          description={t(isAnalysis ? 'analysis.no_results_description' : 'no_articles_description')}
        />
      )}
      {!initialLoading && !error && items.length > 0 && (
        <>
          {frontPage ? <EditorialFrontPage articles={items} moreLabel={t('more_stories')} /> :
            <EditorialCardGrid articles={items} heading="h2" />}
          <LoadMoreTrigger hasMore={hasMore} loading={loading} onLoadMore={loadMore} skeletonType="card" skeletonCount={3} />
        </>
      )}
    </div>
  );
}

function ArticlesContent({ defaultType }) {
  const t = useTranslations('articles');
  const tNav = useTranslations('nav');
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = defaultType === 'analysis' ? 'analysis' : searchParams.get('type') || defaultType;
  const categoryCounts = useArticleCategoryCounts(type);
  const category = searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const search = searchParams.get('search') || '';
  const [locationId, setLocationId] = useState(null);
  const isAnalysis = type === 'analysis';
  useRegisterAnalysisArticlePath(isAnalysis && pathname === '/articles' ? pathname : null);

  const filters = { type, category, tag, search, locationId };
  const categories = (articleCategories.articleTypes[type]?.categories || []).map(category =>
    typeof category === 'string' ? { value: category, label: category } : category
  );

  function feedHref(key, value) {
    const params = new URLSearchParams(searchParams);
    if (key === 'search') params.delete('tag');
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  }

  return (
    <div className="min-h-screen bg-ivory py-6 sm:py-9">
      <div className="app-container">
        <EditorialFeedHeader title={t(isAnalysis ? 'analyses_title' : 'title')} action={user && (
          <Link href="/editor" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700 hover:underline">
            {!isAnalysis && <PlusCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0" />}
            {isAnalysis ? tNav('editor') : t('create_new')}
          </Link>
        )}>
          {isAnalysis && t('analyses_description')}
        </EditorialFeedHeader>
        <EditorialFeedToolbar
          categories={categories}
          categoryCounts={categoryCounts}
          category={category}
          categoryHref={value => feedHref('category', value)}
          query={search || (tag ? `#${tag}` : '')}
          onSearch={value => router.push(feedHref('search', value), { scroll: false })}
        />
        <div className="[&:not(:empty)]:mt-3">
          <LocationFilterBreadcrumb onChange={setLocationId} />
        </div>
        <ArticleResults key={JSON.stringify(filters)} {...filters} />
      </div>
    </div>
  );
}

export default function ArticlesPage({ defaultType = 'articles' }) {
  const tCommon = useTranslations('common');
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-ivory py-8">
        <p role="status" className="text-gray-600">{tCommon('loading')}</p>
      </div>
    }>
      <ArticlesContent defaultType={defaultType} />
    </Suspense>
  );
}
