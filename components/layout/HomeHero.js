'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { heroSettingsAPI, pollAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { idSlug } from '@/lib/utils/slugify';
import VotingIntentionNotice from '@/components/polls/VotingIntentionNotice';
import PollOptionLogo from '@/components/polls/PollOptionLogo';
import VotingIntentionSummary from '@/components/polls/VotingIntentionSummary';
import { PollVoteGroupTotals } from '@/components/polls/PollVoteBreakdown';
import { applyPollVoteCounts, getPollVoteGroups, hasGuestPollResults } from '@/lib/poll-results';
import { 
  ArrowRightIcon,
  EnvelopeOpenIcon,
  MapPinIcon,
} from '@heroicons/react/24/outline';

const DEFAULT_BG_COLOR = '#252627';
const DEFAULT_TITLE = 'Επίλεξε την περιοχή σου';
const DEFAULT_SUBTITLE = 'Όρισε την περιοχή σου στο προφίλ σου για να βλέπεις τα τοπικά θέματα και να συμμετέχεις.';

export function FeaturedLivePoll({ poll, loading, user }) {
  const journey = useTranslations('signupJourney');
  const tPolls = useTranslations('polls');
  const [currentPoll, setCurrentPoll] = useState(poll);
  const [selectedOptionId, setSelectedOptionId] = useState(poll?.userVote?.optionId || null);
  const [submittingOptionId, setSubmittingOptionId] = useState(null);
  const [voteError, setVoteError] = useState(null);

  useEffect(() => {
    setCurrentPoll(poll);
    setSelectedOptionId(poll?.userVote?.optionId || null);
    setSubmittingOptionId(null);
    setVoteError(null);
  }, [poll]);

  if (loading) {
    return (
      <div className="rounded-lg border border-white/15 bg-white/10 p-5 shadow-2xl shadow-black/15 backdrop-blur-md">
        <div className="h-3 w-32 animate-pulse rounded bg-white/20" />
        <div className="mt-3 h-5 w-full animate-pulse rounded bg-white/20" />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="h-8 animate-pulse rounded bg-white/15" />
          <div className="h-8 animate-pulse rounded bg-white/15" />
        </div>
      </div>
    );
  }

  if (!currentPoll) return null;

  if (currentPoll.purpose === 'voting_intention') return <VotingIntentionSummary poll={currentPoll} />;

  const options = Array.isArray(currentPoll.options) ? currentPoll.options : [];
  const isPollActive = currentPoll.status === 'active' && (!currentPoll.deadline || new Date(currentPoll.deadline) > new Date());
  const canVote = isPollActive && (user || currentPoll.voteRestriction === 'anyone');
  const totalVotes = options.reduce((sum, option) => sum + (option.voteCount || 0), 0);
  const splitGuestResults = hasGuestPollResults(currentPoll);
  const canViewResults = currentPoll.resultsVisibility === 'always'
    || (currentPoll.resultsVisibility === 'after_vote' && selectedOptionId !== null)
    || (currentPoll.resultsVisibility === 'after_deadline' && (currentPoll.status === 'closed' || (currentPoll.deadline && new Date(currentPoll.deadline) <= new Date())))
    || (user && (currentPoll.creatorId === user.id || user.role === 'admin'));
  const voteGroups = splitGuestResults && canViewResults ? getPollVoteGroups(options) : null;

  const handleVote = async (optionId) => {
    if (!canVote || submittingOptionId) return;

    setSubmittingOptionId(optionId);
    setVoteError(null);

    try {
      const response = await pollAPI.vote(currentPoll.id, optionId);
      const voteResult = response?.data;
      setSelectedOptionId(optionId);
      setCurrentPoll((prev) => ({
        ...prev,
        userVote: { optionId, createdAt: new Date().toISOString() },
        options: voteResult?.voteCounts ? applyPollVoteCounts(prev.options || [], voteResult) : prev.options,
      }));
    } catch (error) {
      setVoteError(error?.message || 'Η ψήφος δεν καταχωρίστηκε.');
    } finally {
      setSubmittingOptionId(null);
    }
  };

  return (
    <div className="rounded-lg border border-white/25 bg-white/[0.16] p-5 shadow-2xl shadow-black/15 backdrop-blur-md">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sand">
        {currentPoll.purpose === 'voting_intention' ? 'Πρόθεση ψήφου' : 'Δημόσια γνώμη'}
      </p>
      <h2 className="mt-2 text-xl font-bold leading-7 text-white">
        {currentPoll.title}
      </h2>
      {currentPoll.description && (
        <p className="mt-2 line-clamp-3 text-sm leading-6 text-white/75">
          {currentPoll.description}
        </p>
      )}

      <div className="mt-3"><VotingIntentionNotice poll={currentPoll} user={user} /></div>
      <div className="mt-5 max-h-96 overflow-y-auto space-y-2">
        {options.map((option) => {
          const count = option.voteCount || 0;
          const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const isSelected = selectedOptionId === option.id;
          const isSubmitting = submittingOptionId === option.id;

          if (selectedOptionId && !splitGuestResults) {
            return (
              <button
                key={option.id}
                type="button"
                disabled={!canVote || Boolean(submittingOptionId)}
                onClick={() => handleVote(option.id)}
                className="group w-full rounded-lg border border-white/15 bg-white/10 p-3 text-left transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-75"
              >
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className={`flex min-w-0 items-center gap-3 font-semibold ${isSelected ? 'text-sand' : 'text-white/85'}`}>
                    <PollOptionLogo poll={currentPoll} option={option} />
                    {option.text || option.displayText}
                  </span>
                  <span className="shrink-0 text-xs font-bold text-white">
                    {percentage}%
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${isSelected ? 'bg-sand' : 'bg-sand/70'}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-white/55">
                  {count.toLocaleString('el-GR')} {count === 1 ? 'ψήφος' : 'ψήφοι'}
                </p>
              </button>
            );
          }

          return (
            <button
              key={option.id}
              type="button"
              disabled={!canVote || Boolean(submittingOptionId)}
              onClick={() => handleVote(option.id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-left text-sm font-semibold text-white transition hover:border-white/60 hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="flex min-w-0 items-center gap-3"><PollOptionLogo poll={currentPoll} option={option} />{option.text || option.displayText}</span>
              <span className="text-xs text-white/65">
                {isSubmitting ? '...' : isSelected ? tPolls('hub_answered_badge') : 'Ψήφος'}
              </span>
            </button>
          );
        })}
      </div>
      <PollVoteGroupTotals groups={voteGroups} className="mt-4 border-t border-white/20 pt-3 text-xs text-white/85" />

      {voteError && (
        <p className="mt-3 rounded-lg border border-red-200/25 bg-red-500/15 px-3 py-2 text-xs font-medium text-red-50">
          {voteError}
        </p>
      )}
      {!canVote && isPollActive && (
        !user ? <Link href={`/register?next=${encodeURIComponent(`/polls/${currentPoll.id}`)}`} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-bold text-slate-900">{journey('register_to_vote')}</Link>
          : <p className="mt-3 text-sm text-white/85">{journey('poll_requirements')}</p>
      )}
      <div className="mt-4 flex items-center justify-between gap-3">
        <Link href={`/polls/${idSlug(currentPoll.id, currentPoll.title)}`} className="text-xs font-semibold text-white underline">Αποτελέσματα και λεπτομέρειες</Link>
        <span className="text-xs font-medium text-white/70">
          {totalVotes.toLocaleString('el-GR')} {totalVotes === 1 ? 'ψήφος' : 'ψήφοι'}
        </span>
        {!isPollActive && (
          <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white/80">
            Η ψηφοφορία έληξε
          </span>
        )}
      </div>
    </div>
  );
}

export default function HomeHero() {
  const t = useTranslations('democracy');
  const quiz = useTranslations('policyQuiz');
  const journey = useTranslations('signupJourney');
  const actions = useTranslations('homeActions');
  const leaders = useTranslations('politicalLeaders');
  const platform = useTranslations('platformGuide');
  const guide = useTranslations('static_pages');
  const { user, loading: authLoading } = useAuth();
  const area = user?.homeLocation;
  const areaKey = area?.slug || area?.id || user?.homeLocationId;
  const areaHref = areaKey ? `/locations/${areaKey}` : '/profile#location-politics';
  const [heroBg, setHeroBg] = useState({ type: 'color', value: DEFAULT_BG_COLOR });
  // Fetch hero background settings (side-effect only — sets heroBg state)
  useAsyncData(
    () => heroSettingsAPI.get(),
    [],
    {
      onSuccess: (res) => {
        if (!res?.success) return;
        const { backgroundImageUrl, backgroundColor } = res.data;
        const color = backgroundColor || DEFAULT_BG_COLOR;
        if (backgroundImageUrl && /^https?:\/\//.test(backgroundImageUrl)) {
          const img = new Image();
          img.onload = () => setHeroBg({ type: 'image', url: backgroundImageUrl, color });
          img.onerror = () => setHeroBg({ type: 'color', value: color });
          img.src = backgroundImageUrl;
        } else {
          setHeroBg({ type: 'color', value: color });
        }
      },
    }
  );

  const heroStyle =
    heroBg.type === 'image'
      ? {
          backgroundImage: `url(${heroBg.url})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : { backgroundColor: heroBg.value };

  return (
    <>
      {/* Hero banner */}
      <section
        className="relative isolate overflow-hidden bg-charcoal text-white shadow-inner"
        style={heroStyle}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-charcoal/75 via-charcoal/50 to-copper/45 pointer-events-none" />
        <div className="absolute -right-20 -top-36 h-96 w-96 rounded-full border border-white/10 bg-white/[0.04] blur-2xl pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-ivory/20 to-transparent pointer-events-none" />

        <div className={`relative app-container py-10 sm:py-12 ${areaKey ? 'md:py-12' : 'md:py-16'}`}>
          <div className="max-w-4xl animate-fade-in">
            {!authLoading && user && (
              <p className="text-sm mb-2 text-sand font-medium">
                Καλώς ήρθες, {user.firstNameNative || user.username}!
              </p>
            )}

            <h1 className={`max-w-4xl text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl ${areaKey ? 'md:text-4xl' : 'md:text-5xl'}`}>{areaKey ? (area?.name ? `Τι συμβαίνει στην περιοχή σου: ${area.name}` : 'Τι συμβαίνει στην περιοχή σου') : user ? DEFAULT_TITLE : journey('hero_title')}</h1>
            {!areaKey && <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg sm:leading-8">{user ? DEFAULT_SUBTITLE : journey('hero_body')}</p>}
            {user && <div className="mt-5 max-w-2xl text-sm leading-6 text-white/85">
              <p className="font-semibold text-sand">{t('diversityTitle')}</p>
              <p className="mt-1">{t('diversityInvitation')}</p>
            </div>}
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href={user ? areaHref : '/locations'}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-copper px-5 py-3 text-center font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                <MapPinIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
                {areaKey ? 'Δες τα θέματα της περιοχής σου' : user ? 'Επίλεξε την περιοχή σου' : journey('preview_topics')}
              </Link>
              <Link
                href="/quiz"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/60 bg-black/10 px-5 py-3 font-semibold text-white transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                {quiz('cta')} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              </Link>
            </div>
            {!user && <ul className="mt-6 grid max-w-3xl gap-3 text-sm leading-6 text-white/90 sm:grid-cols-3">
              {['benefitArea', 'benefitHistory', 'benefitProposals'].map(key => <li key={key} className="border-l-2 border-sand/60 pl-3">{actions(key)}</li>)}
            </ul>}
            <p className="mt-5 max-w-3xl text-sm leading-6 text-white/80">{journey('advisory_note')}</p>
            {!user && <details className="mt-2 max-w-2xl text-sm leading-6 text-white/85">
              <summary className="cursor-pointer py-2 font-semibold">{journey('who_can_join')}</summary>
              <p className="mt-2">{t('diversityInvitation')}</p>
              <p className="mt-2">{journey('identity_note')}</p>
            </details>}
          </div>
        </div>
      </section>
      <nav aria-label="Συνέχισε τη συμμετοχή σου" className="border-b border-brand-border bg-ivory">
        <div className="app-container flex flex-wrap items-center gap-x-6 py-2 text-sm font-semibold text-charcoal [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center [&>a]:gap-2 [&>a]:underline-offset-4 [&>a:hover]:underline">
          {user ? <Link href="/polls">Ψήφισε σε ένα θέμα</Link> : <Link href="/register">{journey('register_free')}</Link>}
          {areaKey && <Link href="/profile#location-politics">Αλλαγή περιοχής</Link>}
          {user && <Link href="/following">Θέματα που ακολουθείς</Link>}
          <Link href="/progress">Δες την πρόοδο των προτάσεων</Link>
          <Link href="/invitations">
            <EnvelopeOpenIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-copper" />
            {platform('pages.invitations.title')}
          </Link>
          <Link href="/political-leaders">{leaders('title')}</Link>
          <Link href="/contribute/ai">{guide('ai_title')}</Link>
        </div>
      </nav>
    </>
  );
}
