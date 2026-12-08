'use client';

import { useState, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { articleAPI } from '@/lib/api';
import { findNewsCategoryBySlug, getNewsCategoryHref, newsCategories } from '@/lib/utils/newsCategories';
import { EditorialCardGrid, EditorialFeedHeader, EditorialFeedToolbar, EditorialFrontPage, editorialGrid } from '@/components/articles/EditorialFeed';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import { useAsyncData } from '@/hooks/useAsyncData';
import Pagination from '@/components/ui/Pagination';
import { useAuth } from '@/lib/auth-context';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';

function NewsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { categorySlug } = useParams();
  const category = findNewsCategoryBySlug(categorySlug)?.value || searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const search = searchParams.get('search') || '';
  const [locationId, setLocationId] = useState(null);
  const filters = { category, tag, search, locationId };

  function changeSearch(value) {
    const params = new URLSearchParams(searchParams);
    params.delete('tag');
    if (value) params.set('search', value);
    else params.delete('search');
    router.push(getNewsCategoryHref(category, params), { scroll: false });
  }

  return (
    <>
      <EditorialFeedToolbar
        categories={newsCategories}
        category={category}
        categoryHref={value => getNewsCategoryHref(value, searchParams)}
        query={search || (tag ? `#${tag}` : '')}
        onSearch={changeSearch}
      />
      <div className="[&:not(:empty)]:mt-3">
        <LocationFilterBreadcrumb onChange={setLocationId} />
      </div>
      <NewsResults key={JSON.stringify(filters)} filters={filters} />
    </>
  );
}

function NewsResults({ filters }) {
  const t = useTranslations('news');
  const tCommon = useTranslations('common');
  const [page, setPage] = useState(1);
  const resultsTop = useRef(null);
  const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
  const hasFilters = Object.keys(activeFilters).length > 0;
  const frontPage = page === 1 && !hasFilters;

  const { data, loading, error, refetch } = useAsyncData(async () => {
    const response = await articleAPI.getAll({
      page,
      limit: 12,
      status: 'published',
      type: 'news',
      orderBy: 'newsApprovedAt',
      order: 'desc',
      ...activeFilters,
    });
    if (!response.success) throw new Error(response.message || t('error_loading'));
    return response.data;
  }, [page]);

  const articles = data?.articles || [];
  const totalPages = data?.pagination?.totalPages || 1;

  function changePage(nextPage) {
    setPage(Math.max(1, Math.min(totalPages, nextPage)));
    resultsTop.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <div ref={resultsTop} aria-busy={loading} className="scroll-mt-24 pt-6 sm:pt-8">
      {loading && (
        <div className={`${editorialGrid} sm:[&>*]:col-span-3 lg:[&>*]:col-span-2`} role="status" aria-label={tCommon('loading')}>
          <SkeletonLoader type="card" count={3} />
        </div>
      )}
      {error && (
        <EmptyState type="error" title={t('error_loading')} description={error} action={{ text: tCommon('try_again'), onClick: () => refetch() }} />
      )}
      {!loading && !error && articles.length === 0 && (
        <EmptyState type="empty" title={t(hasFilters ? 'no_results' : 'no_news_available')}
          description={t(hasFilters ? 'no_results_description' : 'no_news_description')} />
      )}
      {!loading && !error && articles.length > 0 && (
        frontPage ? <EditorialFrontPage articles={articles} moreLabel={t('more_headlines')} /> :
          <EditorialCardGrid articles={articles} heading="h2" label={t('headlines')} />
      )}
      {!error && <Pagination currentPage={page} totalPages={totalPages} onPageChange={changePage}
        onPrevious={() => changePage(page - 1)} onNext={() => changePage(page + 1)} />}
    </div>
  );
}

export function NewsHeading({ category }) {
  const t = useTranslations('news');
  const { user } = useAuth();
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  return (
    <EditorialFeedHeader title={category || t('title')} action={user && (
      <Link href="/my-news?create=1" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700 hover:underline">
        <PlusCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
        {t('add_new')}
      </Link>
    )}>
      {format.dateTime(now, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Europe/Athens' })}
    </EditorialFeedHeader>
  );
}

export default function NewsListing({ children }) {
  const tCommon = useTranslations('common');

  return (
    <div className="min-h-screen bg-ivory py-6 sm:py-9">
      <div className="app-container">
        {children}
        <Suspense fallback={<p role="status" className="py-8 text-gray-600">{tCommon('loading')}</p>}>
          <NewsContent />
        </Suspense>
      </div>
    </div>
  );
}
