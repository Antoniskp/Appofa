'use client';

import PollAudience from '@/components/polls/PollAudience';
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
  const canVote = isPollActive && (!currentPoll.localAudience || currentPoll.localEligible) && (user || currentPoll.voteRestriction === 'anyone');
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
      if (response === null) return;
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
      <PollAudience poll={currentPoll} />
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
          : currentPoll.localAudience ? <Link className="underline" href="/profile#location-politics">Δες τις δηλώσεις σου</Link>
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
          <div className="grid animate-fade-in lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-x-10 xl:grid-cols-[minmax(0,1fr)_23rem]">

            {/* Left – text & actions */}
            <div className="min-w-0 max-w-4xl">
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
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/quiz" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-copper px-5 py-3 font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                  {quiz('cta')} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
                {!user && <Link href="/register" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-charcoal shadow-lg transition hover:-translate-y-0.5 hover:bg-ivory hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">{journey('register_free')} <ArrowRightIcon className="h-4 w-4" /></Link>}
                <Link href={user ? areaHref : '/locations'} className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 py-3 font-semibold transition hover:-translate-y-0.5 ${user ? 'bg-white text-charcoal shadow-lg hover:bg-ivory' : 'border border-white/45 bg-white/10 text-white backdrop-blur-sm hover:border-white/80 hover:bg-white/15'}`}>
                  <MapPinIcon className="h-5 w-5" />{areaKey ? 'Δες τα θέματα της περιοχής σου' : user ? 'Επίλεξε την περιοχή σου' : journey('preview_topics')}
                </Link>
                {user && <Link href="/polls" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/45 bg-white/10 px-5 py-3 font-semibold text-white backdrop-blur-sm transition hover:border-white/80 hover:bg-white/15">Ψήφισε σε ένα θέμα <ArrowRightIcon className="h-4 w-4" /></Link>}
              </div>
              <div className="mb-5 mt-3 flex flex-wrap items-center gap-x-6 text-white">
                <Link href="/invitations" className="inline-flex min-h-11 items-center gap-2 font-semibold underline decoration-sand/60 underline-offset-4 hover:decoration-white">
                  <EnvelopeOpenIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-sand" />
                  {platform('pages.invitations.title')}
                  <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
                <Link href="/political-leaders" className="inline-flex min-h-11 items-center text-sm font-semibold text-sand hover:underline">
                  {leaders('title')}
                </Link>
              </div>
            </div>
            <Link
              href="/contribute/ai"
              className="group mb-7 rounded-2xl bg-[#f8e9d3] bg-[url('/images/ai-town.svg')] bg-[length:auto_3.5rem] min-[380px]:bg-[length:auto_4.5rem] bg-right-bottom bg-no-repeat p-5 text-[#163f40] shadow-lg transition-shadow hover:shadow-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:mb-0 lg:self-center lg:bg-[length:auto_9rem] lg:px-7 lg:pb-36 lg:pt-7"
            >
              <h2 className="max-w-md text-balance text-xl font-semibold leading-tight tracking-tight lg:text-2xl">{guide('ai_title')}</h2>
              <p className="mt-3 hidden text-sm leading-relaxed lg:block">{guide('ai_invite')}</p>
              <span className="mt-4 inline-flex max-w-[60%] items-center gap-2 text-sm font-semibold text-blue-700 group-hover:underline lg:max-w-none">
                {guide('ai_open')} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              </span>
            </Link>
            <div className="min-w-0 max-w-4xl">
              {!user && <ul className="mb-6 grid max-w-3xl gap-3 text-sm leading-6 text-white/90 sm:grid-cols-3">
                {['benefitArea', 'benefitHistory', 'benefitProposals'].map(key => <li key={key} className="border-l-2 border-sand/60 pl-3">{actions(key)}</li>)}
              </ul>}
              <p className="mb-5 max-w-3xl text-sm leading-6 text-white/80">{journey('advisory_note')}</p>
              {!user && <details className="mb-5 max-w-2xl text-sm leading-6 text-white/85">
                <summary className="cursor-pointer py-2 font-semibold">{journey('who_can_join')}</summary>
                <p className="mt-2">{t('diversityInvitation')}</p>
                <p className="mt-2">{journey('identity_note')}</p>
              </details>}
              <nav aria-label="Συνέχισε τη συμμετοχή σου" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-white/85">
                {areaKey && <Link href="/profile#location-politics">Αλλαγή περιοχής</Link>}
                {user && <Link href="/following">Θέματα που ακολουθείς</Link>}
                <Link href="/progress">Δες την πρόοδο των προτάσεων</Link>
              </nav>

            </div>
          </div>
        </div>
      </section>
    </>
  );
}
