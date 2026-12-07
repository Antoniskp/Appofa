'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { AdjustmentsHorizontalIcon, PlusCircleIcon } from '@heroicons/react/24/outline';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { articleAPI, tagAPI } from '@/lib/api';
import { findNewsCategoryBySlug, getNewsCategoryHref, newsCategories } from '@/lib/utils/newsCategories';
import { EditorialHeadline, EditorialLead, NewsStoryCard } from '@/components/articles/EditorialStories';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import { useAsyncData } from '@/hooks/useAsyncData';
import Pagination from '@/components/ui/Pagination';
import SearchInput from '@/components/ui/SearchInput';
import { useAuth } from '@/lib/auth-context';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';

const primaryCategories = ['Ελλάδα', 'Κόσμος', 'Οικονομία', 'Τεχνολογία'];
const cardGrid = 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6';

function NewsCardGrid({ articles, heading, label }) {
  return (
    <ul className={cardGrid} aria-label={label}>
      {articles.map(article => <li key={article.id} className="min-w-0"><NewsStoryCard article={article} heading={heading} /></li>)}
    </ul>
  );
}

function NewsFrontPage({ articles }) {
  const t = useTranslations('news');
  const [lead, ...headlines] = articles;
  const latest = headlines.slice(0, 4);
  const more = headlines.slice(4);

  return (
    <>
      <div className={latest.length ? 'grid items-start gap-6 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-8' : 'max-w-3xl'}>
        <EditorialLead article={lead} zoomCover showMedia />
        {latest.length > 0 && (
          <section aria-labelledby="latest-news" className="min-w-0 border-t-2 border-charcoal pt-3 md:border-l md:border-t-0 md:border-brand-border md:pl-6 md:pt-0">
            <h2 id="latest-news" className="mb-3 font-serif text-2xl font-bold leading-tight text-charcoal">{t('latest_headlines')}</h2>
            <ul className="divide-y divide-brand-border border-t border-brand-border">
              {latest.map(article => <li key={article.id}><EditorialHeadline article={article} mobilePhoto showMedia /></li>)}
            </ul>
          </section>
        )}
      </div>
      {more.length > 0 && (
        <section aria-labelledby="more-news" className="mt-8 border-t-2 border-charcoal pt-4">
          <h2 id="more-news" className="mb-3 font-serif text-2xl font-bold leading-tight text-charcoal">{t('more_headlines')}</h2>
          <NewsCardGrid articles={more} />
        </section>
      )}
    </>
  );
}

function NewsContent() {
  const t = useTranslations('news');
  const tCommon = useTranslations('common');
  const tArticles = useTranslations('articles');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { categorySlug } = useParams();
  const category = findNewsCategoryBySlug(categorySlug)?.value || searchParams.get('category') || '';
  const tag = searchParams.get('tag') || '';
  const [search, setSearch] = useState('');
  const [locationId, setLocationId] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(null);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [topTags, setTopTags] = useState([]);

  useEffect(() => {
    articleAPI.getCategoryCounts({ type: 'news', status: 'published' })
      .then((response) => { if (response?.success) setCategoryCounts(response.data.counts || {}); })
      .catch(() => {});
    tagAPI.getSuggestions({ articleType: 'news' })
      .then((response) => {
        const tags = Array.isArray(response?.tags) ? response.tags : [];
        setTopTags(tags.slice(0, 5).map(tag => tag?.name || tag).filter(Boolean));
      })
      .catch(() => {});
  }, []);

  function changeTag(value) {
    const params = new URLSearchParams(searchParams);
    if (value) params.set('tag', value);
    else params.delete('tag');
    router.push(getNewsCategoryHref(category, params), { scroll: false });
  }

  const hasCategoryCounts = Object.values(categoryCounts).some(count => count > 0);
  const categoryChoices = newsCategories.filter(({ value }) =>
    !hasCategoryCounts || categoryCounts[value] > 0 || value === category
  );
  const tagChoices = [...new Set([tag, ...topTags].filter(Boolean))];
  const advancedActive = Boolean(search || tag || locationId || (category && !primaryCategories.includes(category)));
  const showFilters = filtersOpen ?? advancedActive;
  const filters = { category, tag, search, locationId };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-brand-border">
        <nav aria-label={t('sections')} className="flex min-w-0 max-w-full gap-x-4 overflow-x-auto scrollbar-none sm:gap-x-6">
          {['', ...primaryCategories].map(value => (
            <Link
              key={value}
              href={getNewsCategoryHref(value, searchParams)}
              scroll={false}
              aria-current={category === value ? 'page' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center border-b-2 text-sm font-semibold hover:text-blue-700 focus-visible:-outline-offset-2 ${category === value ? 'border-copper text-blue-700' : 'border-transparent text-gray-700'}`}
            >
              {value || t('all_sections')}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls="news-filters"
          onClick={() => setFiltersOpen(!showFilters)}
          className={`inline-flex min-h-11 items-center gap-2 text-sm hover:text-blue-700 ${advancedActive || showFilters ? 'font-semibold text-blue-700' : 'text-gray-700'}`}
        >
          <AdjustmentsHorizontalIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
          {t('search_and_filters')}
        </button>
      </div>
      <div id="news-filters" hidden={!showFilters} className="border-b border-brand-border bg-white px-4 py-4 sm:px-5">
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
          <SearchInput
            id="news-search"
            name="search"
            label={t('search_label')}
            placeholder={t('search_placeholder')}
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="min-w-0 sm:col-span-2 lg:col-span-1"
          />
          <label className="min-w-0 text-sm font-medium text-gray-700">
            {tArticles('category')}
            <select name="category" value={category} onChange={event => router.push(getNewsCategoryHref(event.target.value, searchParams), { scroll: false })} className="mt-1 block min-h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-charcoal">
              <option value="">{tCommon('all_categories')}</option>
              {category && !categoryChoices.some(({ value }) => value === category) && (
                <option value={category}>{category}</option>
              )}
              {categoryChoices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium text-gray-700">
            {tArticles('tag')}
            <select name="tag" value={tag} onChange={event => changeTag(event.target.value)} className="mt-1 block min-h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-charcoal">
              <option value="">{t('all_tags')}</option>
              {tagChoices.map(tag => <option key={tag} value={tag}>#{tag}</option>)}
            </select>
          </label>
        </div>
        <div className="[&:not(:empty)]:mt-4">
          <LocationFilterBreadcrumb onChange={setLocationId} />
        </div>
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
        <div className={frontPage ? 'mx-auto max-w-3xl space-y-4' : cardGrid} role="status" aria-label={tCommon('loading')}>
          <SkeletonLoader type={frontPage ? 'text' : 'card'} count={3} />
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
        frontPage ? <NewsFrontPage articles={articles} /> :
          <NewsCardGrid articles={articles} heading="h2" label={t('headlines')} />
      )}
      {!error && <Pagination currentPage={page} totalPages={totalPages} onPageChange={changePage}
        onPrevious={() => changePage(page - 1)} onNext={() => changePage(page + 1)} />}
    </div>
  );
}

export function NewsHeading({ category }) {
  const t = useTranslations('news');
  return <h1 className="font-serif text-5xl font-bold leading-none tracking-tight text-charcoal sm:text-6xl">{category || t('title')}</h1>;
}

export default function NewsListing({ children }) {
  const t = useTranslations('news');
  const tCommon = useTranslations('common');
  const { user } = useAuth();
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  return (
    <div className="min-h-screen bg-ivory py-6 sm:py-9">
      <div className="app-container">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b-[3px] border-copper pb-4">
          <div>
            {children}
            <p className="mt-2 text-sm text-gray-600">
              {format.dateTime(now, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Europe/Athens' })}
            </p>
          </div>
          {user && (
            <Link href="/my-news?create=1" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700 hover:underline">
              <PlusCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
              {t('add_new')}
            </Link>
          )}
        </header>
        <Suspense fallback={<p role="status" className="py-8 text-gray-600">{tCommon('loading')}</p>}>
          <NewsContent />
        </Suspense>
      </div>
    </div>
  );
}
