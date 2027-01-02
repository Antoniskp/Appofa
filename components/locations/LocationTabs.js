import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import ActivityFilters from './ActivityFilters';
import LocationPollCover, { useTimedPolls } from './LocationPollCover';
import LocationActivityImage from '@/components/locations/LocationActivityImage';
import LocationActionSummary from '@/components/locations/LocationActionSummary';
import ProposalUpdate from './ProposalUpdate';
import { activityScopeLabel, locationArticleLabel } from '@/lib/utils/locationActivity';
import CalendarView from '@/components/calendar/CalendarView';
import Link from 'next/link';
import { PeopleList, PEOPLE_TABS } from './LocationPeople';
import { idSlug } from '@/lib/utils/slugify';
import { editorialPath } from '@/lib/utils/editorialPath';
import LocationElectionsTab from '@/components/locations/LocationElectionsTab';
import LocationCandidatesTab from '@/components/locations/LocationCandidatesTab';
import { VALID_TABS } from '@/lib/constants/locations';

const SUGGESTION_TYPE_BADGES = {
  improvement: 'bg-blue-50 text-blue-700 border-blue-200',
  complaint: 'bg-rose-50 text-rose-700 border-rose-200',
  issue: 'bg-amber-50 text-amber-700 border-amber-200',
  request: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const POLL_STATUS_BADGES = {
  open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  closed: 'bg-gray-100 text-gray-700 border-gray-200',
  completed: 'bg-gray-100 text-gray-700 border-gray-200',
};

function formatMetaDate(date) {
  if (!date) return null;
  return new Date(date).toLocaleDateString('el-GR');
}

function FeedItem({ href, title, excerpt, badges = [], metadata = [], compact = false, media, cover, children }) {
  return (
    <article className="group relative h-full overflow-hidden rounded-xl border border-gray-200 bg-white transition-all hover:border-blue-300 hover:bg-blue-50/40">
      {cover || (media && <LocationActivityImage item={media} />)}
      <div className={compact ? 'p-3' : 'p-4'}>
      {badges.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {badges.map((badge) => (
            <span
              key={`${badge.label}-${badge.className}`}
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${badge.className}`}
            >
              {badge.label}
            </span>
          ))}
        </div>
      )}
      <h3 className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-gray-900 group-hover:text-blue-700 transition-colors`}>
        <Link href={href} className="after:absolute after:inset-0 focus-visible:underline">{title}</Link>
      </h3>
      {excerpt && (
        <p className={`mt-1.5 ${compact ? 'text-xs leading-5' : 'text-sm leading-6'} text-gray-600 line-clamp-2`}>{excerpt}</p>
      )}
      {children}
      {metadata.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
          {metadata.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      )}
      </div>
    </article>
  );
}

function TabEmptyState({ title, description, actions = [] }) {
  const getActionButtonClassName = (variant) => (
    variant === 'secondary'
      ? 'inline-flex items-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 transition-colors'
      : 'inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors'
  );

  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/80 px-5 py-8 text-center">
      <h3 className="text-base font-semibold text-gray-900">{title}</h3>
      <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-gray-600">{description}</p>
      {actions.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {actions.map((action) => {
            return (
              <Link
                key={`${action.href}-${action.label}`}
                href={action.href}
                className={getActionButtonClassName(action.variant)}
              >
                {action.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function activityScope(rows, location, scope) {
  const areas = new Map();
  for (const item of rows) {
    const place = item.location || location;
    const label = activityScopeLabel(place);
    if (place?.id && label) areas.set(String(place.id), label);
  }
  const selectedScope = areas.has(scope) ? scope : '';
  const byScope = items => selectedScope
    ? items.filter(item => String(item.location?.id ?? location?.id) === selectedScope)
    : items;
  return { areas, selectedScope, byScope };
}

function AreaFilter({ areas, selectedScope, onScopeChange }) {
  return (
    <label className="mb-4 flex flex-wrap items-center gap-2 text-sm font-medium">Περιοχή
      <select value={selectedScope} onChange={event => onScopeChange(event.target.value)} className="rounded-lg border bg-white px-3 py-2">
        <option value="">Όλες οι περιοχές</option>
        {[...areas].sort((a, b) => a[1].localeCompare(b[1], 'el')).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

function EditorialGrid({ items, location }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(article => (
        <FeedItem
          key={article.id}
          media={article}
          href={editorialPath(article)}
          title={article.title}
          excerpt={article.summary}
          badges={[article.type === 'news'
            ? { label: 'Είδηση', className: 'bg-purple-50 text-purple-700 border-purple-200' }
            : { label: locationArticleLabel(article.type), className: 'bg-green-50 text-green-700 border-green-200' }]}
          metadata={[
            article.hideAuthor || article.author?.username
              ? `από ${article.hideAuthor ? 'Ανώνυμος' : article.author?.username}`
              : null,
            activityScopeLabel(article.location || location),
            formatMetaDate(article.publishedAt || article.createdAt),
          ].filter(Boolean)}
        />
      ))}
    </div>
  );
}

export function MunicipalUpdates({ items, counts, location, loading, filter, scope, onChange, archive }) {
  const t = useTranslations('municipality');
  const nav = useTranslations('nav');
  const { areas, selectedScope, byScope } = activityScope(items, location, scope);
  const timestamp = article => Date.parse(article.publishedAt || article.createdAt) || 0;
  const all = [...byScope(items)].sort((a, b) => timestamp(b) - timestamp(a) || (timestamp(a) ? b.id - a.id : 0));
  const groups = [
    { id: 'all', label: t('allActivity'), rows: all },
    { id: 'news', label: nav('news'), rows: all.filter(item => item.type === 'news') },
    { id: 'articles', label: nav('articles'), rows: all.filter(item => item.type !== 'news') },
  ];
  const current = groups.find(group => group.id === filter) || groups[0];
  const trending = current.rows.filter(item => item.recentComments > 0)
    .sort((a, b) => b.recentComments - a.recentComments).slice(0, 3);
  const newest = current.rows.filter(item => !trending.includes(item)).slice(0, 3);
  const archiveHref = `/locations/${encodeURIComponent(selectedScope || location.slug || location.id)}/updates`
    + (current.id === 'all' ? '' : `?filter=${current.id}`);

  return (
    <section id="location-updates" aria-labelledby="updates-title" className="mb-8 scroll-mt-36 space-y-3">
      <h2 id="updates-title" className="text-lg font-semibold text-gray-900">{t('updates')}</h2>
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div role="group" aria-labelledby="updates-title" className="flex flex-wrap border-b border-gray-200">
          {groups.map(group => (
            <button type="button" key={group.id} aria-pressed={current === group}
              onClick={() => onChange(group.id, selectedScope)}
              className="min-h-11 border-b-2 border-transparent px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 aria-pressed:border-blue-600 aria-pressed:text-blue-700 sm:px-5">
              {group.label}{!loading && ` (${counts?.[group.id] ?? group.rows.length})`}
            </button>
          ))}
        </div>
        <div className="p-4 sm:p-6">
          {!loading && areas.size > 1 && (
            <AreaFilter areas={areas} selectedScope={selectedScope} onScopeChange={value => onChange(current.id, value)} />
          )}
          {loading ? <p role="status">{t('loadingActivity')}</p> : current.rows.length
            ? archive ? <EditorialGrid items={items} location={location} /> : (
              <div className="space-y-6">
                {[['trendingUpdates', trending], ['newestUpdates', newest]].map(([label, rows]) => rows.length > 0 && (
                  <div key={label}>
                    <h3 className="mb-3 font-semibold text-slate-900">{t(label)}</h3>
                    <EditorialGrid items={rows} location={location} />
                  </div>
                ))}
                <div className="flex justify-center border-t border-gray-200 pt-4">
                  <Link href={archiveHref} prefetch={false}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700">
                    {t(`viewUpdates.${current.id}`)} <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            )
            : <p role="status" className="py-4 text-center text-sm text-slate-600">{t('emptyUpdates')}</p>}
        </div>
      </div>
    </section>
  );
}

export default function LocationTabs({
  activeTab,
  activityPanel,
  councilPanel,
  onTabChange,
  activePolls: polls = [],
  newsArticles: news = [],
  regularArticles: articles = [],
  entities,
  suggestions: proposals = [],
  location,
  scope = '',
  onScopeChange,
  candidates = [],
  isAuthenticated,
  locationIdentifier,
  locationId,
  canManageLocations = false,
  TAB_LABELS,
  visibleTabs,
  loading,
  electionData,
}) {
  const t = useTranslations('municipality');
  const [localTab, setSelectedTab] = useState(activeTab);
  const selectedTab = activityPanel ? activeTab : localTab;
  useEffect(() => setSelectedTab(activeTab), [activeTab]);
  const changeTab = (tab) => {
    setSelectedTab(tab);
    onTabChange(tab);
  };

  // Fall back to all tabs if visibleTabs not provided (e.g. during initial load)
  const tabs = visibleTabs && visibleTabs.length > 0 ? visibleTabs : VALID_TABS;
  const feeds = { polls, news, articles, suggestions: proposals };
  const rows = selectedTab === 'recent' ? Object.values(feeds).flat() : feeds[selectedTab] || [];
  const { areas, selectedScope, byScope } = activityScope(rows, location, scope);
  const activePolls = useTimedPolls(byScope(polls));
  const [pollFilter, setPollFilter] = useState(null);
  const isClosed = poll => ['closed', 'completed'].includes(poll.status);
  const completed = activePolls.filter(isClosed).length;
  const ongoing = activePolls.length - completed;
  const pollView = pollFilter ?? (ongoing ? 'active' : 'completed');
  const visiblePolls = activePolls.filter(poll => isClosed(poll) === (pollView === 'completed'));
  const newsArticles = byScope(news);
  const regularArticles = byScope(articles);
  const suggestions = byScope(proposals);

  const suggestionHref = locationId ? '/suggestions/new?locationId=' + locationId : '/suggestions/new';

  // If no tabs have content (and we're not loading), show an empty state
  if (!loading && visibleTabs?.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-8 text-center" role="status">
        <p className="text-gray-400 text-sm">Δεν υπάρχει περιεχόμενο για αυτή την τοποθεσία ακόμα.</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      {/* Tab bar */}
      <div
        className="grid grid-cols-2 border-b border-gray-200 md:flex md:flex-wrap"
        role="tablist"
        aria-label={activityPanel ? t('participation') : 'Δραστηριότητα περιοχής'}
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            role="tab"
            tabIndex={selectedTab === tab ? 0 : -1}
            aria-selected={selectedTab === tab}
            aria-controls={`tabpanel-${tab}`}
            id={`tab-${tab}`}
            onClick={() => changeTab(tab)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                changeTab(tab);
              }
              if (e.key === 'ArrowRight') {
                const next = tabs[(tabs.indexOf(tab) + 1) % tabs.length];
                changeTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }
              if (e.key === 'ArrowLeft') {
                const prev = tabs[(tabs.indexOf(tab) - 1 + tabs.length) % tabs.length];
                changeTab(prev);
                document.getElementById(`tab-${prev}`)?.focus();
              }
            }}
            className={`flex-shrink-0 min-w-0 break-words px-2 sm:px-4 py-3 text-sm font-medium border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              selectedTab === tab
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      {/* Tab panels */}
      <div className="p-4 sm:p-6">
        {!loading && areas.size > 1 && (
          <AreaFilter areas={areas} selectedScope={selectedScope} onScopeChange={onScopeChange} />
        )}
        {selectedTab === 'recent' && (
          <div id="tabpanel-recent" role="tabpanel" aria-labelledby="tab-recent">
            <LocationActionSummary location={location} polls={activePolls} suggestions={suggestions} news={newsArticles} articles={regularArticles} loading={loading} embedded />
          </div>
        )}
        {activityPanel && ['issues', 'proposals'].map(tab => (
          <div key={tab} id={`tabpanel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} hidden={selectedTab !== tab}>
            {activityPanel(tab)}
          </div>
        ))}
        {councilPanel && (
          <div id="tabpanel-council" role="tabpanel" aria-labelledby="tab-council" hidden={selectedTab !== 'council'}>
            {councilPanel}
          </div>
        )}
        {/* Polls tab */}
        <div
          id="tabpanel-polls"
          role="tabpanel"
          aria-labelledby="tab-polls"
          hidden={selectedTab !== 'polls'}
        >
          {loading ? (
            <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
          ) : activePolls.length === 0 ? (
            <TabEmptyState
              title="Δεν υπάρχουν ακόμη ψηφοφορίες"
              description={
                canManageLocations
                  ? 'Δεν έχει συνδεθεί ακόμη κάποια τοπική ψηφοφορία. Μπορείς να δημιουργήσεις μία νέα ή να επιστρέψεις αργότερα όταν δημοσιευτεί σχετικό περιεχόμενο.'
                  : 'Δεν έχει συνδεθεί ακόμη κάποια τοπική ψηφοφορία για αυτή την περιοχή.'
              }
              actions={[
                { href: locationId ? `/polls/create?locationId=${locationId}` : '/polls/create', label: '+ Ξεκίνησε ψηφοφορία' },
                { href: `/locations/${locationIdentifier}?tab=suggestions#location-content`, label: 'Δες προτάσεις', variant: 'secondary' },
              ]}
            />
          ) : (
            <div>
              <ActivityFilters label={t('communityPolls')} value={pollView} onChange={setPollFilter} options={[
                { value: 'active', label: t('activePolls'), count: ongoing },
                { value: 'completed', label: t('completedPolls'), count: completed },
              ]} />
              {!visiblePolls.length && <p>{t(pollView === 'active' ? 'noActivePolls' : 'noCompletedPolls')}</p>}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visiblePolls.map(poll => (
                  <FeedItem
                    key={poll.id}
                    cover={<LocationPollCover poll={poll} location={location} />}
                    href={`/polls/${idSlug(poll.id, poll.title)}`}
                    title={poll.title}
                    excerpt={poll.description}
                    badges={[
                      { label: 'Ψηφοφορία', className: 'bg-sky-50 text-sky-700 border-sky-200' },
                      { label: ({ active: 'Ενεργή', open: 'Ανοιχτή', closed: 'Ολοκληρωμένη', completed: 'Ολοκληρωμένη', draft: 'Πρόχειρη' })[poll.status] || 'Ψηφοφορία', className: POLL_STATUS_BADGES[poll.status] || 'bg-gray-100 text-gray-700 border-gray-200' },
                    ]}
                    metadata={[
                      poll.hideCreator || poll.creator?.username
                        ? `από ${poll.hideCreator ? 'Ανώνυμος' : poll.creator?.username}`
                        : null,
                      activityScopeLabel(poll.location || location),
                      formatMetaDate(poll.createdAt),
                    ].filter(Boolean)}
                    compact
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* News tab */}
        {tabs.includes('news') && (
          <div
            id="tabpanel-news"
            role="tabpanel"
            aria-labelledby="tab-news"
            hidden={selectedTab !== 'news'}
          >
            {loading ? (
              <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
            ) : newsArticles.length === 0 ? (
              <TabEmptyState
                title="Δεν υπάρχουν ακόμη τοπικές ειδήσεις"
                description="Δεν έχει συνδεθεί ακόμη ειδησεογραφικό περιεχόμενο με αυτή την τοποθεσία. Δες τις τοπικές πληροφορίες και τα μέσα ενημέρωσης για περισσότερα σημεία αναφοράς."
                actions={[
                  { href: '#location-local-info', label: 'Τοπικές πληροφορίες', variant: 'secondary' },
                ]}
              />
            ) : (
              <EditorialGrid items={newsArticles} location={location} />
            )}
          </div>
        )}

        {/* Articles tab */}
        {tabs.includes('articles') && (
          <div
            id="tabpanel-articles"
            role="tabpanel"
            aria-labelledby="tab-articles"
            hidden={selectedTab !== 'articles'}
          >
            {loading ? (
              <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
            ) : regularArticles.length === 0 ? (
              <TabEmptyState
                title="Δεν υπάρχουν ακόμη άρθρα ή αναλύσεις"
                description="Δεν έχουν συνδεθεί ακόμη άρθρα ή αναλύσεις με αυτή την τοποθεσία."
                actions={[
                  { href: '#location-overview', label: 'Επιστροφή στη σύνοψη', variant: 'secondary' },
                ]}
              />
            ) : (
              <EditorialGrid items={regularArticles} location={location} />
            )}
          </div>
        )}

        {PEOPLE_TABS.filter(tab => tabs.includes(tab)).map(tab => (
          <div key={tab} id={`tabpanel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} hidden={selectedTab !== tab}>
            {loading ? (
              <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
            ) : (
              <PeopleList tab={tab} entities={entities} isAuthenticated={isAuthenticated} />
            )}
          </div>
        ))}

        {tabs.includes('candidates') && (
          <div id="tabpanel-candidates" role="tabpanel" aria-labelledby="tab-candidates" hidden={selectedTab !== 'candidates'}>
            <LocationCandidatesTab candidates={candidates} loading={loading} locationIdentifier={locationIdentifier} />
          </div>
        )}

        {/* Suggestions tab */}
        {tabs.includes('suggestions') && <div
          id="tabpanel-suggestions"
          role="tabpanel"
          aria-labelledby="tab-suggestions"
          hidden={selectedTab !== 'suggestions'}
        >
          {loading ? (
            <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
          ) : suggestions.length === 0 ? (
            <TabEmptyState
              title="Δεν υπάρχουν ακόμη προτάσεις"
              description={
                canManageLocations
                  ? 'Δεν έχει ανοίξει ακόμη κάποια οργανωμένη πρόταση για αυτή την περιοχή. Μπορείς να ξεκινήσεις τη συζήτηση με μια νέα πρόταση.'
                  : 'Δεν έχει ανοίξει ακόμη κάποια οργανωμένη πρόταση για αυτή την περιοχή.'
              }
              actions={[
                { href: suggestionHref, label: '+ Ξεκίνησε πρόταση' },
                { href: `/locations/${locationIdentifier}?tab=polls#location-content`, label: 'Δες ψηφοφορίες', variant: 'secondary' },
              ]}
            />
          ) : (
            <div className="space-y-4">
              {suggestions.map(suggestion => (
                <FeedItem
                  key={suggestion.id}
                  href={`/suggestions/${suggestion.id}`}
                  title={suggestion.title}
                  excerpt={suggestion.body}
                  badges={[
                    {
                      label: ({ legislative_initiative: 'Νομοθετική πρωτοβουλία', idea: 'Ιδέα', problem: 'Πρόβλημα', problem_request: 'Ερώτημα κοινότητας', location_suggestion: 'Αίτημα τοποθεσίας' })[suggestion.type] || 'Πρόταση',
                      className: SUGGESTION_TYPE_BADGES[suggestion.type] || 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    },
                  ]}
                  metadata={[
                    (suggestion.hideCreator && !suggestion.author)
                      ? 'από Ανώνυμος'
                      : (suggestion.author?.username ? `από ${suggestion.author.username}` : null),
                    activityScopeLabel(suggestion.location || location),
                    formatMetaDate(suggestion.createdAt),
                  ].filter(Boolean)}
                  media={suggestion.photos?.some((photo) => photo?.url) ? suggestion : null}
                >
                  <ProposalUpdate proposal={suggestion} />
                </FeedItem>
              ))}
            </div>
          )}
        </div>}

        {selectedTab === 'events' && <div id="tabpanel-events" role="tabpanel" aria-labelledby="tab-events"><CalendarView locationId={locationId} /></div>}{/* Elections tab */}
        <div
          id="tabpanel-elections"
          role="tabpanel"
          aria-labelledby="tab-elections"
          hidden={selectedTab !== 'elections'}
        >
          {activityPanel && selectedTab === 'elections' && candidates.length > 0 && (
            <section className="mb-6 space-y-3">
              <h3 className="font-semibold">{TAB_LABELS.candidates}</h3>
              <LocationCandidatesTab candidates={candidates} loading={loading} locationIdentifier={locationIdentifier} />
            </section>
          )}
          {selectedTab === 'elections' && electionData && (
            <LocationElectionsTab
              locationId={electionData.locationId}
              locationType={electionData.locationType}
              isAuthenticated={electionData.isAuthenticated}
              currentUserId={electionData.currentUserId}
            />
          )}
        </div>
      </div>
    </div>
  );
}
