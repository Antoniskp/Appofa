'use client';

import Link from 'next/link';
import { editorialPath } from '@/lib/utils/editorialPath';
import { useNewsExpiry } from '@/hooks/useNewsExpiry';
import dynamic from 'next/dynamic';
import ManifestSupporters from '@/components/home/ManifestSupporters';
import PollTopics from '@/components/home/PollTopics';
import { useTranslations } from 'next-intl';
import { useHomepageData } from '@/hooks/useHomepageData';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';
import { useAuth } from '@/lib/auth-context';
import ParticipationRow from '@/components/home/ParticipationRow';
import PersonOfDay from '@/components/home/PersonOfDay';
import HomeHero from '@/components/HomeHero';
import HomeActionLanes from '@/components/HomeActionLanes';
import HomeEditorial from '@/components/home/HomeEditorial';
import PollCard from '@/components/polls/PollCard';
import CivicQuestionCard from '@/components/civicQuestions/CivicQuestionCard';
import { civicQuestionAPI, suggestionAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import SuggestionCard from '@/components/SuggestionCard';
import HomepageSection from '@/components/HomepageSection';
import OnboardingCard from '@/components/OnboardingCard';
import CountryEntryPopup from '@/components/geo/CountryEntryPopup';
import LocalActivity from '@/components/home/LocalActivity';
import ActiveLocations from '@/components/home/ActiveLocations';

function CitizensParliamentSection({ user, countryCode }) {
  const t = useTranslations('citizensParliament');
  const { data, setData, loading, error, refetch } = useAsyncData(
    () => civicQuestionAPI.getAll({ countryCode, scope: 'parliament', sortBy: 'newest', limit: 3 }),
    [user?.id, user?.role, user?.homeLocationId],
  );
  return (
    <HomepageSection
      title={t('title')}
      subtitle={t('intro')}
      linkHref="/citizens-parliament"
      linkLabel={t('more')}
      loading={loading}
      error={error}
      onRetry={refetch}
      emptyTitle={t('empty')}
      items={data?.data || []}
      renderItem={question => (
        <CivicQuestionCard key={question.id} civicQuestion={question} user={user} fromParliament
          onVoteSuccess={updated => setData(current => ({
            ...current, data: current.data.map(item => item.id === updated.id ? { ...updated, countryCode: item.countryCode } : item),
          }))} />
      )}
    />
  );
}

function FeaturedInitiatives() {
  const { data } = useAsyncData(() => suggestionAPI.getAll({
    type: 'legislative_initiative', status: 'open', sort: 'top', limit: 3,
  }), []);
  if (!data?.data?.length) return null;
  return (
    <HomepageSection
      title="Νομοθετικές Πρωτοβουλίες Πολιτών"
      subtitle="Η υποστήριξη στην Απόφαση δεν αποτελεί επίσημη υπογραφή."
      linkHref="/legislative-initiatives"
      linkLabel="Όλες οι πρωτοβουλίες"
      items={data.data}
      renderItem={post => <SuggestionCard key={post.id} suggestion={post} />}
    />
  );
}

const VideoThumbnailCard = dynamic(() => import('@/components/articles/VideoThumbnailCard'));
const PoliticalMapWidget = dynamic(() => import('@/components/political/PoliticalMapWidget'), { ssr: false });
const editorialSections = ['latestAnalysis', 'latestGreekNews', 'latestWorldNews', 'latestNews', 'latestArticles'];

export default function HomePageClient({ initialPayload = null }) {
  const tNews = useTranslations('news');
  const tHome = useTranslations('home');
  const tMap = useTranslations('homeMap');
  const { user } = useAuth();
  const countryCode = useDirectoryCountry();
  const homeLocationId = user?.homeLocation?.id || user?.homeLocationId;

  const { data, loading, error, retry } = useHomepageData(user, initialPayload);
  const { latestArticles = [], latestAnalysis = [], latestNews = [], latestGreekNews = [], latestWorldNews = [],
    videos = [], polls = [], suggestions = [],
    manifestData = [], homepageSettings = null, featuredPoll = null } = data;
  const breaking = latestNews.find(item => item.newsPlacement === 'breaking');
  useNewsExpiry([...latestNews, ...latestGreekNews, ...latestWorldNews], () => retry(editorialSections));
  const pollsLoading = loading('polls');
  const suggestionsLoading = loading('suggestions');
  const videosLoading = loading('videos');
  const manifestLoading = loading('manifestData');
  const featuredPollLoading = loading('featuredPoll');
  const pollsError = error('polls');
  const suggestionsError = error('suggestions');
  const videosError = error('videos');
  const isVisibleForAudience = audience => audience === 'all' ||
    (audience === 'guest' && !user) || (audience === 'registered' && Boolean(user));

  const failedEditorialSections = editorialSections.filter(error);
  const featuredPollConfig = homepageSettings?.featuredPoll;
  const shouldShowFeaturedPoll =
    Boolean(featuredPollConfig?.enabled) &&
    isVisibleForAudience(featuredPollConfig?.audience || 'all') &&
    (featuredPollLoading || Boolean(featuredPoll));

  return (
    <div className="bg-ivory">
      <HomeHero />
      {breaking && (
        <Link href={editorialPath(breaking)} className="block border-y border-red-200 bg-red-50 text-red-950 hover:bg-red-100">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <span className="shrink-0 rounded bg-red-700 px-2 py-1 text-xs font-bold uppercase text-white">{tNews('breaking')}</span>
            <span className="min-w-0 break-words font-serif text-lg font-bold leading-tight">{breaking.title}</span>
          </div>
        </Link>
      )}
      <CountryEntryPopup isAuthenticated={Boolean(user)} />
        <HomepageSection
          title={tMap('political')}
          subtitle={tMap('widgetDescription')}
          linkHref="/map?layer=political"
          linkLabel={tMap('openMap')}
          loading={false}
          items={[]}
          emptyTitle=""
          emptyDescription=""
          skeletonCount={3}
          bgColor="bg-white"
          renderItem={() => null}
          footerSlot={<ActiveLocations locations={data.activeLocations} />}
          mapSlot={
            <div className="-mt-2 md:-mt-3">
              <PoliticalMapWidget
                homeLocationId={user?.votingLocationId}
                homeLocation={null}
                electoralDistrictSlug={user?.electoralDistrictSlug}
              />
            </div>
          }
        />
      <CitizensParliamentSection key={countryCode + (user?.id ?? 'guest')} countryCode={countryCode} user={user} />
      <PersonOfDay />
      <ParticipationRow user={user}
        featuredPoll={shouldShowFeaturedPoll ? featuredPoll : null}
        featuredPollLoading={shouldShowFeaturedPoll && featuredPollLoading}
      />

      {homeLocationId && <LocalActivity
        key={`${user.id}:${user.role}:${homeLocationId}`}
        location={user.homeLocation}
        locationId={homeLocationId}
      />}
      <HomeEditorial
        analysis={latestAnalysis[0]}
        news={latestNews.filter(item => item.id !== breaking?.id)}
        greekNews={latestGreekNews.filter(item => item.id !== breaking?.id)}
        worldNews={latestWorldNews.filter(item => item.id !== breaking?.id)}
        articles={latestArticles}
        loading={editorialSections.some(loading)}
        error={failedEditorialSections.length > 0}
        onRetry={() => retry(failedEditorialSections)}
      />

      <HomepageSection
        title={tHome('top_polls_title')}
        linkHref="/polls"
        linkLabel={tHome('all_polls')}
        loading={pollsLoading}
        error={pollsError}
        onRetry={() => retry(['polls'])}
        items={polls}
        emptyTitle={tHome('empty_polls_title')}
        emptyDescription={tHome('empty_polls_description')}
        skeletonCount={3}
        bgColor="bg-white"
        renderItem={(poll) => <PollCard key={poll.id} poll={poll} variant="homepage" />}
        footerSlot={<PollTopics />}
      />

      <HomeActionLanes user={user} />

      {user && (
        <div className="app-container pt-4 pb-0">
          <OnboardingCard user={user} />
        </div>
      )}

      <HomepageSection
        title={tHome('top_suggestions_title')}
        subtitle={tHome('top_suggestions_subtitle')}
        linkHref="/suggestions"
        loading={suggestionsLoading}
        error={suggestionsError}
        onRetry={() => retry(['suggestions'])}
        items={suggestions}
        emptyTitle={tHome('empty_suggestions_title')}
        emptyDescription={tHome('empty_suggestions_description')}
        skeletonCount={3}
        bgColor="bg-ivory"
        renderItem={(suggestion) => <SuggestionCard key={suggestion.id} suggestion={suggestion} />}
      />

      <FeaturedInitiatives />

      <HomepageSection
        title={tHome('latest_videos_title')}
        linkHref="/videos"
        linkLabel={tHome('all_videos')}
        loading={videosLoading}
        error={videosError}
        onRetry={() => retry(['videos'])}
        items={videos.slice(0, 3)}
        emptyTitle={tHome('empty_videos_title')}
        emptyDescription={tHome('empty_videos_description')}
        skeletonCount={3}
        bgColor="bg-ivory"
        renderItem={(video) => <VideoThumbnailCard key={video.id} article={video} variant="homepage" />}
      />

      {(homepageSettings?.manifestSection?.enabled ?? true) &&
        !error('homepageSettings') &&
        isVisibleForAudience(homepageSettings?.manifestSection?.audience || 'all') &&
        !manifestLoading && manifestData.length > 0 && <ManifestSupporters manifestData={manifestData} />}

    </div>
  );
}
