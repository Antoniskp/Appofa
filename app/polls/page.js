'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { pollAPI, tagAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import PollCard from '@/components/polls/PollCard';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import EmptyState from '@/components/ui/EmptyState';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useFilters } from '@/hooks/useFilters';
import Pagination from '@/components/ui/Pagination';
import SearchInput from '@/components/ui/SearchInput';
import CategoryPills from '@/components/ui/CategoryPills';
import FilterBar from '@/components/ui/FilterBar';
import ListPageToolbar from '@/components/ui/ListPageToolbar';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';
import articleCategories from '@/config/articleCategories.json';

function PollsContent() {
  const tPolls = useTranslations('polls');
  const tCommon = useTranslations('common');
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const initialTag = searchParams.get('tag') || '';
  const initialCategory = searchParams.get('category') || '';
  const initialVoteRestriction = searchParams.get('voteRestriction') || '';
  const [selectedView, setSelectedView] = useState(null);
  const view = selectedView || (user && !searchParams.toString() ? 'unanswered' : 'all');
  const {
    filters,
    page,
    totalPages,
    setTotalPages,
    handleFilterChange,
    nextPage,
    prevPage,
    goToPage,
    updateFilter,
  } = useFilters({
    status: '',
    category: initialCategory,
    tag: initialTag,
    search: '',
    locationId: /^\d+$/.test(searchParams.get('locationId') || '') ? searchParams.get('locationId') : null,
    voteRestriction: initialVoteRestriction,
  });

  const [categoryCounts, setCategoryCounts] = useState({});
  const [countsLoaded, setCountsLoaded] = useState(false);
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [topTags, setTopTags] = useState([]);

  useEffect(() => {
    pollAPI.getCategoryCounts({ status: 'active' })
      .then((res) => { if (res?.success) setCategoryCounts(res.data.counts); })
      .catch((err) => console.error('Failed to fetch poll category counts:', err))
      .finally(() => setCountsLoaded(true));
    tagAPI.getSuggestions({ entityType: 'poll' })
      .then((res) => {
        const tags = Array.isArray(res?.tags) ? res.tags : [];
        setTopTags(tags.slice(0, 5).map((t) => t?.name || t).filter(Boolean));
      })
      .catch(() => {});
  }, []);

  const { data: polls, loading, error, refetch } = useAsyncData(
    async () => {
      if (authLoading) return { data: [] };
      const params = {
        page,
        limit: 12,
        ...filters,
        ...(user && view !== 'all' ? { personal: view } : {}),
      };
      
      // Remove empty filters
      Object.keys(params).forEach(key => {
        if (!params[key]) delete params[key];
      });

      const response = await pollAPI.getAll(params);
      if (response.success) {
        return response;
      }
      return { data: [], pagination: { totalPages: 1 } };
    },
    [page, filters, view, user?.id, authLoading],
    {
      initialData: [],
      transform: (response) => {
        setTotalPages(response.pagination?.totalPages || 1);
        return response.data || [];
      }
    }
  );

  return (
    <div className="bg-gray-50 min-h-screen py-6 md:py-8">
      <div className="app-container">
        <header className="mb-4">
          <h1 className="text-2xl font-bold text-gray-900">{tPolls('hub_title')}</h1>
          <p className="mt-1 hidden text-sm text-gray-600 sm:block">{tPolls('hub_description')}</p>
          {user ? (
            <>
              <div
                role="group"
                aria-label={tPolls('hub_title')}
                className="mt-3 inline-flex max-w-full overflow-x-auto rounded-lg border border-brand-border bg-white p-1 scrollbar-none"
              >
                {['unanswered', 'answered', 'all'].map(value => (
                  <button key={value} type="button" aria-pressed={view === value}
                    onClick={() => { setSelectedView(value); goToPage(1); }}
                    className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${view === value ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-blue-50'}`}>
                    {tPolls(`hub_${value}`)}
                  </button>
                ))}
              </div>
              {!user.homeLocationId && view !== 'all' && (
                <Link href="/profile#location-politics" className="mt-2 block text-sm font-medium text-blue-700 underline">Δες τις δηλώσεις κατοικίας και ψηφοφορίας</Link>
              )}
            </>
          ) : !authLoading && (
            <Link href="/login" className="mt-1 inline-block text-sm font-medium text-blue-700 underline">{tPolls('hub_sign_in')}</Link>
          )}
        </header>
        {/* Location Breadcrumb */}
        <LocationFilterBreadcrumb
          value={filters.locationId}
          onChange={(locationId) => updateFilter('locationId', locationId)}
        />

        {/* Search, Category Pills, and compact filters */}
        <ListPageToolbar
          searchSlot={
            <SearchInput
              name="search"
              placeholder={tPolls('search_placeholder')}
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
                {
                  name: 'status',
                  label: tPolls('status'),
                  type: 'select',
                  options: [
                    { value: '', label: tPolls('all_statuses') },
                    { value: 'active', label: tPolls('active') },
                    { value: 'closed', label: tPolls('closed') },
                  ],
                },
                {
                  name: 'voteRestriction',
                  label: 'Δικαίωμα ψήφου',
                  type: 'select',
                  options: [
                    { value: '', label: 'Όλες οι ψηφοφορίες' },
                    { value: 'anyone', label: 'Χωρίς εγγραφή' },
                    { value: 'authenticated', label: 'Μόνο εγγεγραμμένοι' },
                    { value: 'locals_only', label: 'Τοπική συμμετοχή' },
                  ],
                },
              ]}
            />
          }
          actionsSlot={
            user && (
              <Link
                href="/polls/create"
                className="inline-flex min-w-0 max-w-full items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium md:justify-start md:whitespace-nowrap"
              >
                <PlusCircleIcon className="h-5 w-5 shrink-0" />
                <span className="truncate">{tPolls('new_poll')}</span>
              </Link>
            )
          }
          extraSlot={
            <CategoryPills
              categories={(articleCategories.pollCategories || []).map(cat => ({ value: cat, label: cat }))}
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

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <SkeletonLoader type="card" count={6} />
          </div>
        )}

        {/* Error State */}
        {error && (
          <EmptyState
            type="error"
            title={tPolls('error_loading')}
            description={error}
            action={{
              text: tCommon('try_again'),
              onClick: () => window.location.reload()
            }}
          />
        )}

        {/* Empty State */}
        {!loading && !error && polls.length === 0 && (
          <EmptyState
            type="empty"
            title={tPolls(view === 'unanswered' ? 'hub_empty' : 'not_found_title')}
            description={tPolls(view === 'unanswered' ? 'hub_empty_description' : 'not_found_description')}
            action={user && view === 'all' ? {
              text: tPolls('create_one'),
              onClick: () => window.location.href = '/polls/create'
            } : undefined}
          />
        )}

        {/* Polls Grid */}
        {!loading && !error && polls.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {polls.map((poll) => (
              <PollCard key={`${user?.id || 'guest'}-${poll.id}`} poll={poll} variant="grid"
                onVoted={view !== 'all' ? () => { if (page > 1) goToPage(1); else refetch(); } : undefined} />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && polls.length > 0 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={goToPage}
            onPrevious={prevPage}
            onNext={nextPage}
          />
        )}
      </div>
    </div>
  );
}

export default function PollsPage() {
  const tCommon = useTranslations('common');
  return (
    <Suspense fallback={
      <div className="bg-gray-50 min-h-screen py-8 flex items-center justify-center">
        <p className="text-gray-600">{tCommon('loading')}</p>
      </div>
    }>
      <PollsContent />
    </Suspense>
  );
}
