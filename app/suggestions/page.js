'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { INITIATIVE, initiativeOption, InitiativeNotice } from '@/components/suggestions/Initiative';
import { usePathname, useSearchParams } from 'next/navigation';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { suggestionAPI, tagAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import FilterBar from '@/components/ui/FilterBar';
import SearchInput from '@/components/ui/SearchInput';
import CategoryPills from '@/components/ui/CategoryPills';
import ListPageToolbar from '@/components/ui/ListPageToolbar';
import { useInfiniteData } from '@/hooks/useInfiniteData';
import { useFilters } from '@/hooks/useFilters';
import articleCategories from '@/config/articleCategories.json';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';
import SuggestionCard from '@/components/SuggestionCard';
import LoadMoreTrigger from '@/components/ui/LoadMoreTrigger';
import RecipientLabel from '@/components/suggestions/RecipientLabel';

const suggestionCategoryOptions = (articleCategories.suggestionCategories || []).map((cat) => ({
  value: cat,
  label: cat,
}));

function SuggestionsContent() {
  const tCommon = useTranslations('common');
  const tRecipients = useTranslations('suggestionRecipients');
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const initiatives = usePathname() === '/legislative-initiatives';
  const mine = searchParams.get('mine') === 'true';
  const initialTag = searchParams.get('tag') || '';
  const recipientKey = searchParams.get('recipientKey') || '';
  const [addressedOnly, setAddressedOnly] = useState(false);
  const {
    filters,
    handleFilterChange,
    updateFilter,
  } = useFilters({ type: initiatives ? INITIATIVE : '', status: '', sort: 'newest', category: '', tag: initialTag, search: '', locationId: /^\d+$/.test(searchParams.get('locationId') || '') ? searchParams.get('locationId') : null });

  const createHref = filters.type === INITIATIVE ? '/suggestions/new?type=legislative_initiative'
    : filters.locationId ? `/suggestions/new?locationId=${filters.locationId}` : '/suggestions/new';
  const createLabel = filters.type === INITIATIVE ? 'Νέα πρωτοβουλία' : 'Νέα Πρόταση';
  const [categoryCounts, setCategoryCounts] = useState({});
  const [countsLoaded, setCountsLoaded] = useState(false);
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [topTags, setTopTags] = useState([]);

  useEffect(() => {
    let current = true;
    suggestionAPI.getCategoryCounts({ type: filters.type })
      .then((res) => { if (current && res?.success) setCategoryCounts(res.data.counts); })
      .catch((err) => console.error('Failed to fetch suggestion category counts:', err))
      .finally(() => { if (current) setCountsLoaded(true); });
    return () => { current = false; };
  }, [filters.type]);

  useEffect(() => {
    tagAPI.getSuggestions({ entityType: 'suggestion' })
      .then((res) => {
        const tags = Array.isArray(res?.tags) ? res.tags : [];
        setTopTags(tags.slice(0, 5).map((t) => t?.name || t).filter(Boolean));
      })
      .catch(() => {});
  }, []);

  const { items: suggestions, loading, initialLoading, error, hasMore, loadMore } = useInfiniteData(
    async (p, lim) => {
      const params = { page: p, limit: lim, ...filters };
      if (recipientKey) params.recipientKey = recipientKey;
      if (addressedOnly) params.addressed = 'true';
      if (mine && user?.id) params.authorId = user.id;
      Object.keys(params).forEach((k) => { if (!params[k]) delete params[k]; });
      const response = await suggestionAPI.getAll(params);
      const items = response?.data || [];
      const pagination = response?.pagination || {};
      return {
        items,
        hasMore: (pagination.currentPage ?? p) < (pagination.totalPages ?? 1),
      };
    },
    12,
    [filters, mine, user?.id, recipientKey, addressedOnly]
  );

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="app-container">
        {initiatives ? (
          <section className="mb-5 space-y-3 rounded-xl border border-blue-100 bg-white p-5">
            <Link href="/suggestions" className="text-sm text-blue-700 underline">← Όλες οι προτάσεις</Link>
            <h1 className="text-2xl font-bold text-slate-900">Νομοθετικές Πρωτοβουλίες Πολιτών</h1>
            <p>Διαβάστε προτάσεις νόμων ανά άρθρο, εξετάστε την αιτιολογική έκθεση και εκφράστε την υποστήριξή σας.</p>
            <InitiativeNotice />
          </section>
        ) : <div className="mb-5 rounded-xl border border-blue-100 bg-white p-4">
          <h1 className="text-xl font-semibold text-gray-900">{tRecipients('heading')}</h1>
          <p className="mt-1 text-sm text-gray-600">{tRecipients('intro')}</p>
          <Link href="/legislative-initiatives" className="mt-3 inline-block rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800">
            Νομοθετικές Πρωτοβουλίες Πολιτών →
          </Link>
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={addressedOnly} onChange={event => setAddressedOnly(event.target.checked)} />
            {tRecipients('only_addressed')}
          </label>
          {recipientKey && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-blue-800">
            {suggestions[0]?.recipient ? <RecipientLabel recipient={suggestions[0].recipient} /> : <span>{tRecipients('office_feed')}</span>}
            <Link href="/suggestions" className="underline">{tRecipients('all_suggestions')}</Link>
          </div>}
        </div>}
        {/* Location Breadcrumb */}
        <LocationFilterBreadcrumb
          value={filters.locationId}
          onChange={(locationId) => updateFilter('locationId', locationId)}
        />

        {/* Search, Filters, and action button */}
        <ListPageToolbar
          searchSlot={
            <SearchInput
              name="search"
              placeholder="Αναζήτηση προτάσεων..."
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              className="w-full"
            />
          }
          filtersSlot={
            <FilterBar
              filters={filters}
              onChange={handleFilterChange}
              isOpen={filterBarOpen}
              onToggle={() => setFilterBarOpen((prev) => !prev)}
              filterConfig={[
                ...(initiatives ? [] : [{
                  name: 'type',
                  label: 'Τύπος',
                  type: 'select',
                  options: [
                    { value: '', label: 'Όλοι οι τύποι' },
                    initiativeOption,
                    { value: 'idea', label: 'Ιδέα' },
                    { value: 'problem', label: 'Πρόβλημα' },
                    { value: 'problem_request', label: 'Ερώτημα Κοινότητας' },
                    { value: 'location_suggestion', label: 'Τοποθεσία' },
                  ],
                }]),
                {
                  name: 'status',
                  label: 'Κατάσταση',
                  type: 'select',
                  options: [
                    { value: '', label: 'Όλες οι καταστάσεις' },
                    { value: 'open', label: 'Ανοιχτό' },
                    { value: 'under_review', label: 'Σε Εξέταση' },
                    { value: 'implemented', label: 'Υλοποιήθηκε' },
                    { value: 'rejected', label: 'Απορρίφθηκε' },
                  ],
                },
                {
                  name: 'sort',
                  label: 'Ταξινόμηση',
                  type: 'select',
                  options: [
                    { value: 'newest', label: 'Νεότερα' },
                    { value: 'top', label: 'Κορυφαία' },
                  ],
                },
              ]}
            />
          }
          actionsSlot={
            user && (
              <Link
                href={createHref}
                className="inline-flex min-w-0 max-w-full items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium md:justify-start md:whitespace-nowrap"
              >
                <PlusCircleIcon className="h-5 w-5 shrink-0" />
                {createLabel}
              </Link>
            )
          }
          extraSlot={
            <CategoryPills
              categories={suggestionCategoryOptions}
              selected={filters.category}
              onSelect={(cat) => updateFilter('category', cat)}
              counts={categoryCounts}
              countsLoaded={countsLoaded}
              allLabel={tCommon('all_categories')}
              topTags={topTags}
              selectedTag={filters.tag}
              onTagSelect={(tag) => updateFilter('tag', tag)}
            />
          }
        />

        {/* Content */}
        {initialLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
            <SkeletonLoader count={6} type="card" />
          </div>
        ) : error ? (
          <EmptyState
            title="Σφάλμα φόρτωσης"
            description={error}
            icon="error"
          />
        ) : suggestions.length === 0 ? (
          <EmptyState
            title={filters.type === INITIATIVE ? 'Δεν βρέθηκαν πρωτοβουλίες' : 'Δεν βρέθηκαν προτάσεις'}
            description={filters.type === INITIATIVE ? 'Δοκιμάστε άλλα φίλτρα ή ξεκινήστε μια πρωτοβουλία.' : 'Γίνετε ο πρώτος που θα μοιραστεί μια ιδέα!'}
            action={user ? { label: createLabel, href: createHref } : undefined}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
              {suggestions.map((suggestion) => (
                <SuggestionCard key={suggestion.id} suggestion={suggestion} />
              ))}
            </div>
            <LoadMoreTrigger
              hasMore={hasMore}
              loading={loading}
              onLoadMore={loadMore}
              skeletonType="card"
              skeletonCount={3}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function SuggestionsPage() {
  return (
    <Suspense fallback={
      <div className="bg-gray-50 min-h-screen py-8 flex items-center justify-center">
        <p className="text-gray-600">Loading...</p>
      </div>
    }>
      <SuggestionsContent />
    </Suspense>
  );
}
