'use client';

import { useNewsExpiry } from '@/hooks/useNewsExpiry';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { getNewsCategoryHref, newsCategories } from '@/lib/utils/newsCategories';
import { EditorialCardGrid, EditorialFeedHeader, EditorialFeedToolbar, EditorialFrontPage } from '@/components/articles/EditorialFeed';
import EmptyState from '@/components/ui/EmptyState';
import Pagination from '@/components/ui/Pagination';
import { useAuth } from '@/lib/auth-context';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';

export default function NewsListing({ query, categoryLabel, data, locationPath, categoryCounts }) {
  const router = useRouter();
  const t = useTranslations('news');
  const tCommon = useTranslations('common');
  const tSearch = useTranslations('siteSearch');
  const { category, tag, search, locationId, page } = query;
  const filters = Object.fromEntries(Object.entries({ tag, search, locationId }).filter(([, value]) => value));
  const hasFilters = Boolean(category || tag || search || locationId);
  const articles = data?.articles || [];
  useNewsExpiry(articles, () => router.refresh());
  const totalPages = data?.pagination?.totalPages || 1;
  const pageHref = (nextPage) => getNewsCategoryHref(category, {
    ...filters,
    ...(nextPage > 1 ? { page: nextPage } : {}),
  });

  function changeSearch(value) {
    const params = new URLSearchParams(filters);
    params.delete('tag');
    if (value) params.set('search', value);
    else params.delete('search');
    router.push(getNewsCategoryHref(category, params), { scroll: false });
  }

  function changeLocation(id) {
    const params = new URLSearchParams(filters);
    if (id) params.set('locationId', id);
    else params.delete('locationId');
    router.push(getNewsCategoryHref(category, params), { scroll: false });
  }

  return (
    <>
      <NewsHeading category={categoryLabel} />
      <EditorialFeedToolbar
        categories={newsCategories}
        categoryCounts={categoryCounts}
        category={category}
        categoryHref={value => getNewsCategoryHref(value, filters)}
        query={search || (tag ? `#${tag}` : '')}
        onSearch={changeSearch}
      />
      <div className="[&:not(:empty)]:mt-3">
        {locationId && !locationPath.length ? (
          <button type="button" className="text-sm text-blue-700 underline" onClick={() => changeLocation(null)}>
            {tSearch('clearLocation')}
          </button>
        ) : <LocationFilterBreadcrumb path={locationPath} onChange={changeLocation} />}
      </div>
      <div className="scroll-mt-24 pt-6 sm:pt-8">
        {!data ? (
          <EmptyState type="error" title={t('error_loading')} action={{ text: tCommon('try_again'), onClick: () => router.refresh() }} />
        ) : articles.length === 0 ? (
          <EmptyState type="empty" title={t(hasFilters ? 'no_results' : 'no_news_available')}
            description={t(hasFilters ? 'no_results_description' : 'no_news_description')} />
        ) : page === 1 && !hasFilters ? (
          <EditorialFrontPage articles={articles} moreLabel={t('more_headlines')} />
        ) : <EditorialCardGrid articles={articles} heading="h2" label={t('headlines')} />}
        <Pagination currentPage={page} totalPages={totalPages} pageHref={pageHref}
          previousLabel={tSearch('previous')} nextLabel={tSearch('next')} label={t('pagination')} />
      </div>
    </>
  );
}

function NewsHeading({ category }) {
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
