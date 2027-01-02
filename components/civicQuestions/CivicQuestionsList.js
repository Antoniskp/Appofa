'use client';

import { Suspense, useState } from 'react';
import QuestionScopes from '@/components/civicQuestions/QuestionScopes';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { FunnelIcon, PlusCircleIcon } from '@heroicons/react/24/outline';
import { civicQuestionAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';
import { useFilters } from '@/hooks/useFilters';
import SearchInput from '@/components/ui/SearchInput';
import Pagination from '@/components/ui/Pagination';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import CivicQuestionCard from '@/components/civicQuestions/CivicQuestionCard';
import LocationScope from '@/components/civicQuestions/LocationScope';
import { useLocale, useTranslations } from 'next-intl';

const ALL_FILTERS = { status: '', decision: '', sourceType: '', category: '', location: '', sortBy: 'newest', search: '', myArea: '', closingSoon: '' };
const DEFAULT_FILTERS = { ...ALL_FILTERS, status: 'open' };
const CONTROL_CLASS = 'min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function CivicQuestionsList({ citizensParliament = false }) {
  if (citizensParliament) return <Suspense fallback={null}><ScopedList citizensParliament /></Suspense>;
  return <LocationScope>{location => <ScopedList location={location} />}</LocationScope>;
}

function ScopedList({ location, citizensParliament }) {
  const params = useSearchParams();
  const countryCode = useDirectoryCountry();
  const initial = { ...(citizensParliament ? ALL_FILTERS : DEFAULT_FILTERS) };
  for (const key of ['category', 'search', 'sortBy', 'decision', 'closingSoon', 'status']) {
    if (params.has(key)) initial[key] = params.get(key);
  }
  if (initial.status === 'all') initial.status = '';
  if (!['', 'closed', 'archived', 'open'].includes(initial.status)) initial.status = 'open';
  if (!['pending', 'decided', 'postponed'].includes(initial.decision)) initial.decision = '';
  if (!['closing_soon', 'most_voted'].includes(initial.sortBy)) initial.sortBy = 'newest';
  if (initial.closingSoon !== 'true') initial.closingSoon = '';
  return <QuestionList key={countryCode + params.toString()} location={location} citizensParliament={citizensParliament} countryCode={countryCode} initial={initial} />;
}

function QuestionList({ location, citizensParliament, countryCode, initial }) {
  const locale = useLocale();
  const locationName = (locale === 'el' && location?.name_local) || location?.name;
  const national = location?.type === 'country' && (location.slug === 'greece' || location.code === 'GR');
  const createHref = '/civic-questions/create' + (location ? '?locationId=' + location.id : '');
  const t = useTranslations('civicQuestions');
  const chamber = useTranslations('citizensParliament');
  const tConsultations = useTranslations('consultations');
  const { user } = useAuth();
  const {
    filters, page, totalPages, setTotalPages, handleFilterChange,
    nextPage, prevPage, goToPage, updateFilter, updateFilters,
  } = useFilters(initial);
  const [scopes, setScopes] = useState(null);
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const { data: featured } = useAsyncData(
    () => location || citizensParliament ? null : civicQuestionAPI.getFeatured({ countryCode }),
    [user?.id, user?.homeLocationId, user?.role],
    { transform: (response) => response?.success ? response.data : null }
  );
  const { data: categories, error: categoriesError, refetch: refetchCategories } = useAsyncData(
    () => civicQuestionAPI.getCategories({ countryCode }),
    [user?.id, user?.homeLocationId, user?.role],
    { initialData: [], transform: (response) => response.data || [] }
  );
  // Quick filters and search already show their selection; only advanced filters need removable chips.
  const activeFilters = Object.entries(filters).filter(([key, value]) => value && (
    ['sourceType', 'category', 'location'].includes(key) || (key === 'status' && value !== 'open')
  ));
  const filterCount = activeFilters.length;
  const hasCustomFilters = activeFilters.length > 0 || filters.search || filters.myArea || filters.closingSoon || filters.decision;
  const showAllIssues = () => updateFilters(ALL_FILTERS);
  const { data: civicQuestions, setData: setCivicQuestions, loading, error, refetch } = useAsyncData(
    async () => {
      const params = { countryCode, page, limit: 12, ...filters, includeScopes: true };
      if (citizensParliament) params.scope = 'parliament';
      if (location) params.locationId = location.id;
      Object.keys(params).forEach((key) => { if (!params[key]) delete params[key]; });
      const response = await civicQuestionAPI.getAll(params);
      if (!response.success) throw new Error(response.message || t('list.error_description'));
      return response;
    },
    [page, filters, location?.id, user?.id, user?.homeLocationId, user?.role],
    {
      initialData: [],
      transform: (response) => {
        setScopes(response.scopes);
        setTotalPages(response.pagination?.totalPages || 1);
        setTotal(response.pagination?.total || 0);
        return response.data || [];
      },
    }
  );
  const contextLinks = (
    <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm leading-relaxed">
      <p className="text-gray-600">{t('list.advisory')}</p>
      {!location && ['ALL', 'GR'].includes(countryCode) && <Link href="/locations/greece" className="font-semibold text-blue-700 underline">{t('area.greece')}</Link>}
      {(!location || national) && <Link href="/parliamentary-consultations" className="rounded font-semibold text-blue-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">{tConsultations('title')} <span aria-hidden="true">→</span></Link>}
    </div>
  );
  const filterConfig = [
    { name: 'status', label: t('form.status'), options: [
      { value: '', label: t('list.all_statuses') },
      ...['open', 'closed', 'archived'].map((value) => ({ value, label: t(`status.${value}`) })),
    ] },
    { name: 'sourceType', label: t('list.source'), options: [
      { value: '', label: t('list.all_sources') },
      ...['parliament', 'european_commission', 'municipal_council', 'regional_council', 'other'].map((value) => ({ value, label: t(`source_types.${value}`) })),
    ] },
    { name: 'category', label: t('form.category'), options: [
      { value: '', label: t('list.all_categories') },
      ...(filters.category && !categories.includes(filters.category) ? [{ value: filters.category, label: filters.category }] : []),
      ...categories.map((value) => ({ value, label: value })),
    ] },
  ];

  return (
    <div className="min-h-screen bg-gray-50 py-2 sm:py-8">
      <div className="app-container">
        {citizensParliament ? (
          <header className="mb-5">
            <div className="rounded-2xl bg-charcoal px-5 py-6 text-white sm:px-8 sm:py-8">
              <h1 className="font-serif text-3xl font-bold sm:text-4xl">{chamber('title')}</h1>
              <p className="mt-2 max-w-3xl text-lg text-ivory">{chamber('pageIntro')}</p>
              <p className="mt-3 text-sm text-ivory">{t('list.advisory')}</p>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-sand underline underline-offset-4">
                <Link href="/civic-questions">{t('list.title')}</Link>
                <Link href="/parliamentary-consultations">{tConsultations('title')}</Link>
              </div>
            </div>
            <QuestionScopes parliament countryCode={countryCode} scopes={scopes} filters={filters} />
          </header>
        ) : <header className="mb-1 sm:mb-5">
          {location && <div className="mb-2 flex flex-wrap gap-x-4 text-sm font-semibold text-blue-700">
            <Link href={'/locations/' + (location.slug || location.id)}>← {locationName}</Link>
            <Link className="underline" href="/civic-questions">{t('list.show_all')}</Link>
          </div>}
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{t('list.title')}{location && ' · ' + locationName}</h1>
          <QuestionScopes location={location} countryCode={countryCode} scopes={scopes} filters={filters} />
          <p className="mt-2 hidden text-base text-gray-700 sm:block">{t('list.intro')}</p>
          <div className="hidden sm:block">{contextLinks}</div>
          <details className="mt-1 sm:mt-2">
            <summary id="participation-guide" className="w-fit cursor-pointer rounded py-2 text-sm font-semibold text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">{t('guide.title')}</summary>
            <div className="mt-2 rounded-xl border border-gray-200 bg-white p-5">
              <p className="mb-4 text-sm text-gray-700 sm:hidden">{t('list.intro')}</p>
              <div className="mb-3 sm:hidden">{contextLinks}</div>
              {!user && <p className="mb-4 text-sm text-gray-700">{t('list.sign_in_note')}</p>}
              <ol className="grid gap-4 md:grid-cols-3">
                {['read', 'participate', 'results'].map((step, index) => (
                  <li key={step} className="flex items-start gap-3">
                    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800">{index + 1}</span>
                    <div><h2 className="font-semibold text-gray-900">{t(`guide.${step}_title`)}</h2><p className="mt-1 text-sm leading-relaxed text-gray-600">{t(`guide.${step}_description`)}</p></div>
                  </li>
                ))}
              </ol>
              <details className="mt-4 border-t border-gray-200 pt-4">
                <summary className="cursor-pointer text-sm font-medium text-blue-800">{t('guide.faq_title')}</summary>
                <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
                  {['eligibility', 'statuses', 'source', 'visibility'].map((topic) => (
                    <div key={topic}><dt className="font-semibold text-gray-900">{t(`guide.${topic}_question`)}</dt><dd className="mt-1 leading-relaxed text-gray-600">{t(`guide.${topic}_answer`)}</dd></div>
                  ))}
                </dl>
              </details>
            </div>
          </details>
        </header>}
        {featured && filters.status === 'open' && !hasCustomFilters && (
          <section aria-labelledby="featured-issue" className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-5">
            <h2 id="featured-issue" className="text-sm font-semibold text-blue-800">{t('featured.title')}</h2>
            <p className="mt-1 text-sm text-gray-600">{t('featured.reason')}</p>
            <Link href={`/civic-questions/${featured.id}`} className="mt-2 block rounded text-lg font-semibold text-gray-900 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">{featured.title} <span aria-hidden="true">→</span></Link>
            <p className="mt-2 text-sm text-gray-700">{t('featured.participants', { count: featured.recentParticipants })}</p>
          </section>
        )}
        <section id="issue-list" aria-labelledby="issue-list-heading" className="scroll-mt-6">
          <h2 id="issue-list-heading" className="sr-only">{t('guide.browse_title')}</h2>
          <div className="mb-2 flex flex-wrap gap-1.5 sm:mb-3 sm:gap-2" role="group" aria-label={t('list.quick_filters')}>
            {[
              { label: t('list.all'), selected: !Object.entries(filters).some(([key, value]) => key !== 'sortBy' && value), values: ALL_FILTERS },
              { label: t('list.open'), selected: filters.status === 'open' && !filters.closingSoon, values: { status: 'open', closingSoon: '', decision: '' } },
              ...['pending', 'decided', 'postponed'].map(decision => ({
                label: t(`decision.${decision}`), selected: filters.decision === decision, secondary: decision === 'postponed',
                values: { decision: filters.decision === decision ? '' : decision, status: '', closingSoon: '' },
              })),
              { label: t('area.results'), secondary: true, selected: filters.status === 'closed', values: { status: 'closed', closingSoon: '', decision: '' } },
              { label: t('list.sort_closing_soon'), secondary: true, selected: Boolean(filters.closingSoon), values: { status: 'open', closingSoon: 'true', sortBy: 'closing_soon', decision: '' } },
              ...(!location && !citizensParliament && user ? [{ label: t('list.my_area'), selected: Boolean(filters.myArea), values: { myArea: filters.myArea ? '' : 'true', location: '' } }] : []),
            ].map(({ label, selected, values, secondary }) => (
              <button key={label} type="button" aria-pressed={selected} onClick={() => updateFilters(values)} className={`min-h-11 rounded-full border px-2.5 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:px-3 ${secondary && !filterBarOpen && !selected ? 'hidden sm:block' : ''} ${selected ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}>{label}</button>
            ))}
          </div>
          <div className="grid min-w-0 gap-1.5 sm:gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <label htmlFor="civic-question-search" className="sr-only">{t('list.search_placeholder')}</label>
              <SearchInput id="civic-question-search" name="search" placeholder={t('list.search_placeholder')} value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} className="w-full" />
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" aria-expanded={filterBarOpen} aria-controls="civic-filters" onClick={() => setFilterBarOpen((prev) => !prev)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                <FunnelIcon aria-hidden="true" className="h-4 w-4" />{t('list.filters')}
                {filterCount > 0 && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800">{filterCount}</span>}
              </button>
              <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-gray-600">
                <span className="sr-only sm:not-sr-only">{t('list.sort')}</span>
                <select name="sortBy" value={filters.sortBy} onChange={handleFilterChange} aria-label={t('list.sort')} className={CONTROL_CLASS}>
                  {['newest', 'closing_soon', 'most_voted'].map((value) => <option key={value} value={value}>{t(`list.sort_${value}`)}</option>)}
                </select>
              </label>
            </div>
          </div>
          {filterBarOpen && (
            <div id="civic-filters" className="mt-3 grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
              {filterConfig.filter(({ name }) => !citizensParliament || name !== 'sourceType').map(({ name, label, options }) => (
                <label key={name} className="min-w-0 text-sm font-medium text-gray-700">{label}
                  <select name={name} value={filters[name]} onChange={(event) => name === 'status' ? updateFilters({ status: event.target.value, closingSoon: '' }) : handleFilterChange(event)} className={`${CONTROL_CLASS} mt-1`}>
                    {options.map(({ value, label: optionLabel }) => <option key={value} value={value}>{optionLabel}</option>)}
                  </select>
                </label>
              ))}
              {!location && !citizensParliament && <label className="min-w-0 text-sm font-medium text-gray-700">{t('form.location')}<input name="location" value={filters.location} onChange={handleFilterChange} placeholder={t('list.location_placeholder')} className={`${CONTROL_CLASS} mt-1`} /></label>}
              {categoriesError && <p role="status" className="text-sm text-gray-600 sm:col-span-2 lg:col-span-4">{t('list.categories_error')} <button type="button" onClick={refetchCategories} className="font-medium text-blue-700 underline">{t('list.retry')}</button></p>}
            </div>
          )}
          <div className="my-1 flex flex-wrap items-center justify-between gap-3 sm:my-4">
            <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
              {loading ? <span role="status" className="text-gray-600">{t('list.loading')}</span> : !error && <span className="font-medium text-gray-700">{t('list.result_count', { count: total })}</span>}
              {activeFilters.map(([key, value]) => {
                const label = key === 'status' ? t(`status.${value}`) : key === 'sourceType' ? t(`source_types.${value}`) : value;
                return <button key={key} type="button" className="rounded-full bg-gray-100 px-3 py-2 text-gray-700" aria-label={t('list.remove_filter', { label })} onClick={() => updateFilter(key, '')}>{label} ×</button>;
              })}
              {hasCustomFilters && <button type="button" onClick={() => updateFilters(citizensParliament ? ALL_FILTERS : DEFAULT_FILTERS)} className="py-2 text-blue-700 underline">{t('list.clear')}</button>}
            </div>
            {user && !citizensParliament && <Link href={createHref} className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-blue-700 hover:underline"><PlusCircleIcon aria-hidden="true" className="h-4 w-4" />{t('list.new_civic_question')}</Link>}
          </div>
          {loading && <div className="grid grid-cols-1 gap-5 md:grid-cols-2"><SkeletonLoader type="card" count={6} /></div>}
          {error && <EmptyState type="error" title={t('list.error_title')} description={error} action={{ text: t('list.retry'), onClick: refetch }} />}
          {!loading && !error && civicQuestions.length === 0 && <EmptyState type="empty" title={t('list.empty_title')} description={t('list.empty_description')} action={Object.values(filters).some((value) => value && value !== 'newest') ? { text: t('list.show_all'), onClick: showAllIssues } : user && !citizensParliament ? { text: t('list.create_action'), href: createHref } : undefined} />}
          {!loading && !error && civicQuestions.length > 0 && <>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{civicQuestions.map((civicQuestion) => <CivicQuestionCard fromParliament={citizensParliament} key={civicQuestion.id} civicQuestion={civicQuestion} user={user} onVoteSuccess={(updated) => setCivicQuestions((questions) => questions.map((question) => question.id === updated.id ? { ...updated, countryCode: question.countryCode } : question))} />)}</div>
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={goToPage} onNext={nextPage} onPrevious={prevPage} />
          </>}
        </section>
      </div>
    </div>
  );
}
