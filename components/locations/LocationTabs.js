import { useEffect, useState } from 'react';
import LocationActivityImage from '@/components/locations/LocationActivityImage';
import LocationActionSummary from '@/components/locations/LocationActionSummary';
import ProposalUpdate from './ProposalUpdate';
import { activityScopeLabel, locationArticleLabel } from '@/lib/utils/locationActivity';
import CalendarView from '@/components/calendar/CalendarView';
import Link from 'next/link';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import Image from 'next/image';
import { UserCircleIcon } from '@heroicons/react/24/outline';
import { idSlug } from '@/lib/utils/slugify';
import { editorialPath } from '@/lib/utils/editorialPath';
import UserRow from '@/components/user/UserRow';
import LoginLink from '@/components/ui/LoginLink';
import LocationElectionsTab from '@/components/locations/LocationElectionsTab';
import LocationCandidatesTab from '@/components/locations/LocationCandidatesTab';
import { VALID_TABS } from '@/lib/constants/locations';

const CLAIM_STATUS_BADGES = {
  unclaimed: { label: 'Αδιεκδίκητο', cls: 'bg-amber-100 text-amber-700' },
  pending: { label: 'Σε Αναμονή', cls: 'bg-blue-100 text-blue-700' },
  claimed: { label: 'Επαληθευμένο', cls: 'bg-green-100 text-green-700' },
};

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

function FeedItem({ href, title, excerpt, badges = [], metadata = [], compact = false, media, poll = false, children }) {
  return (
    <article className="group relative h-full overflow-hidden rounded-xl border border-gray-200 bg-white transition-all hover:border-blue-300 hover:bg-blue-50/40">
      {media && <LocationActivityImage item={media} poll={poll} />}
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

export default function LocationTabs({
  activeTab,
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
  const [selectedTab, setSelectedTab] = useState(activeTab);
  useEffect(() => setSelectedTab(activeTab), [activeTab]);
  const changeTab = (tab) => {
    setSelectedTab(tab);
    onTabChange(tab);
  };

  // Fall back to all tabs if visibleTabs not provided (e.g. during initial load)
  const tabs = visibleTabs && visibleTabs.length > 0 ? visibleTabs : VALID_TABS;
  const feeds = { polls, news, articles, suggestions: proposals };
  const rows = selectedTab === 'recent' ? Object.values(feeds).flat() : feeds[selectedTab] || [];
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
  const activePolls = byScope(polls);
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
        className="flex border-b border-gray-200 overflow-x-auto"
        role="tablist"
        aria-label="Δραστηριότητα περιοχής"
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
            className={`flex-shrink-0 px-5 py-3 text-sm font-medium border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
          <label className="mb-4 flex flex-wrap items-center gap-2 text-sm font-medium">Περιοχή
            <select value={selectedScope} onChange={event => onScopeChange(event.target.value)} className="rounded-lg border bg-white px-3 py-2">
              <option value="">Όλες οι περιοχές</option>
              {[...areas].sort((a, b) => a[1].localeCompare(b[1], 'el')).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        {selectedTab === 'recent' && (
          <div id="tabpanel-recent" role="tabpanel" aria-labelledby="tab-recent">
            <LocationActionSummary location={location} polls={activePolls} suggestions={suggestions} news={newsArticles} articles={regularArticles} loading={loading} embedded />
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
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {activePolls.map(poll => (
                <FeedItem
                  key={poll.id}
                  media={poll}
                  poll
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
          )}
        </div>

        {/* News tab */}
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
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {newsArticles.map(article => (
                <FeedItem
                  key={article.id}
                  media={article}
                  href={`/news/${idSlug(article.id, article.title)}`}
                  title={article.title}
                  excerpt={article.summary}
                  badges={[
                    { label: 'Είδηση', className: 'bg-purple-50 text-purple-700 border-purple-200' },
                  ]}
                  metadata={[
                    article.hideAuthor || article.author?.username
                      ? `από ${article.hideAuthor ? 'Ανώνυμος' : article.author?.username}`
                      : null,
                    activityScopeLabel(article.location || location),
                    formatMetaDate(article.createdAt),
                  ].filter(Boolean)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Articles tab */}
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
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {regularArticles.map(article => (
                <FeedItem
                  key={article.id}
                  media={article}
                  href={editorialPath(article)}
                  title={article.title}
                  excerpt={article.summary}
                  badges={[
                    { label: locationArticleLabel(article.type), className: 'bg-green-50 text-green-700 border-green-200' },
                  ]}
                  metadata={[
                    article.hideAuthor || article.author?.username
                      ? `από ${article.hideAuthor ? 'Ανώνυμος' : article.author?.username}`
                      : null,
                    activityScopeLabel(article.location || location),
                    formatMetaDate(article.createdAt),
                  ].filter(Boolean)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Users tab */}
        <div
          id="tabpanel-users"
          role="tabpanel"
          aria-labelledby="tab-users"
          hidden={selectedTab !== 'users'}
        >
          {loading ? (
            <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
          ) : entities.usersCount === 0 ? (
            <p className="text-center text-gray-500 py-8">Δεν έχουν συνδεθεί ακόμη μέλη με την περιοχή.</p>
          ) : isAuthenticated ? (
            entities.users.length > 0 ? (
              <div className="space-y-1 border border-gray-200 rounded-md divide-y divide-gray-100">
                {entities.users.map(u => (
                  <UserRow key={u.id} user={u} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-600">Δεν υπάρχουν ορατά μέλη.</p>
            )
          ) : (
            <div className="py-4">
              <p className="text-sm text-gray-600 mb-4">
                Συνδέσου για να δεις {entities.usersCount} μέλη από αυτή την περιοχή.
              </p>
              <div className="flex gap-3">
                <LoginLink
                  className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                >
                  Σύνδεση
                </LoginLink>
                <Link
                  href="/register"
                  className="inline-flex items-center px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors"
                >
                  Εγγραφή
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Unclaimed persons tab */}
        <div
          id="tabpanel-unclaimed"
          role="tabpanel"
          aria-labelledby="tab-unclaimed"
          hidden={selectedTab !== 'unclaimed'}
        >
          {loading ? (
            <p className="text-center text-gray-400 py-8 animate-pulse">Φόρτωση…</p>
          ) : entities.unclaimedCount === 0 ? (
            <p className="text-center text-gray-500 py-8">Δεν υπάρχουν αδιεκδίκητα πρόσωπα σε αυτή την τοποθεσία.</p>
          ) : isAuthenticated ? (
            entities.unclaimed.length > 0 ? (
              <div className="space-y-1 border border-gray-200 rounded-md divide-y divide-gray-100">
                {entities.unclaimed.map(person => {
                  const fullName = [person.firstNameNative, person.lastNameNative]
                    .filter(v => v?.trim())
                    .join(' ')
                    .trim() || person.username?.trim() || 'Άγνωστο';
                  const claimBadge = CLAIM_STATUS_BADGES[person.claimStatus] || CLAIM_STATUS_BADGES.claimed;
                  return (
                    <div key={person.id} className="relative flex items-center gap-4 rounded-lg px-4 py-3 hover:bg-gray-50">
                      {person.photo
                        ? <ExpandablePhoto src={person.photo} name={fullName} className="z-10 rounded-full">
                            <Image src={person.photo} alt="" width={80} height={80} unoptimized={person.photo.startsWith('/uploads/')} className="h-10 w-10 rounded-full object-cover" />
                          </ExpandablePhoto>
                        : <UserCircleIcon className="h-10 w-10 text-gray-300 flex-shrink-0" />
                      }
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {person.slug ? (
                            <Link href={`/persons/${person.slug}`} className="truncate font-medium text-gray-900 after:absolute after:inset-0 focus-visible:underline">{fullName}</Link>
                          ) : <span className="truncate font-medium text-gray-900">{fullName}</span>}
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${claimBadge.cls}`}>{claimBadge.label}</span>
                        </div>
                        {person.username && <p className="text-xs text-gray-500">@{person.username}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-600">Δεν υπάρχουν ορατά πρόσωπα.</p>
            )
          ) : (
            <div className="py-4">
              <p className="text-sm text-gray-600 mb-4">
                Συνδεθείτε για να δείτε {entities.unclaimedCount} αδιεκδίκητα πρόσωπα από αυτή την τοποθεσία.
              </p>
              <div className="flex gap-3">
                <LoginLink className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
                  Σύνδεση
                </LoginLink>
                <Link href="/register" className="inline-flex items-center px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors">
                  Εγγραφή
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Candidate registrations tab */}
        <div
          id="tabpanel-candidates"
          role="tabpanel"
          aria-labelledby="tab-candidates"
          hidden={selectedTab !== 'candidates'}
        >
          <LocationCandidatesTab
            candidates={candidates}
            loading={loading}
            locationIdentifier={locationIdentifier}
          />
        </div>

        {/* Suggestions tab */}
        <div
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
                      label: ({ idea: 'Ιδέα', problem: 'Πρόβλημα', problem_request: 'Ερώτημα κοινότητας', location_suggestion: 'Αίτημα τοποθεσίας' })[suggestion.type] || 'Πρόταση',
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
        </div>

        {selectedTab === 'events' && <div id="tabpanel-events" role="tabpanel" aria-labelledby="tab-events"><CalendarView locationId={locationId} /></div>}{/* Elections tab */}
        <div
          id="tabpanel-elections"
          role="tabpanel"
          aria-labelledby="tab-elections"
          hidden={selectedTab !== 'elections'}
        >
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
