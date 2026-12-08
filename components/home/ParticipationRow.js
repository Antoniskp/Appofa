'use client';

import Link from 'next/link';
import { ArrowRightIcon, ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { FeaturedLivePoll } from '@/components/layout/HomeHero';
import PolicyQuiz from './PolicyQuiz';

const card = 'rounded-xl border border-gray-200 bg-white p-5 text-charcoal';
const label = 'mb-3 text-xs font-bold uppercase tracking-widest text-copper';
const button = 'inline-flex min-h-11 items-center rounded-lg border border-current px-4 text-sm font-semibold';

export default function ParticipationRow({ user, featuredPoll, featuredPollLoading }) {
  const t = useTranslations('home');

  return <section aria-label="Συμμετοχή και επικαιρότητα" className="app-container grid gap-4 py-6 lg:grid-cols-2">
    <PolicyQuiz />
    {featuredPoll || featuredPollLoading
      ? <div className="rounded-xl bg-slate-900 text-white"><FeaturedLivePoll poll={featuredPoll} loading={featuredPollLoading} user={user} /></div>
      : <article className={card}><p className={label}>Ψηφοφορίες</p><h2 className="mb-4 text-xl font-bold">Σε ποια θέματα θέλεις να ψηφίσεις;</h2><Link className={button} href="/polls">Δες τις ψηφοφορίες</Link></article>}
    <article className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl border border-brand-border bg-white p-5 text-charcoal lg:col-span-2">
      <span className="hidden h-11 w-11 shrink-0 items-center justify-center self-start rounded-lg bg-sand text-blue-700 sm:inline-flex" aria-hidden="true">
        <ChatBubbleLeftRightIcon className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-[1_1_22rem]">
        <h2 className="text-xl font-bold">{t('party_participation.title')}</h2>
        <p className="mt-1 text-sm leading-6 text-gray-700">{t('party_participation.description')}</p>
      </div>
      <Link href="/elections/political-parties" className={`${button} gap-2 text-blue-700 hover:bg-ivory`}>
        {t('party_participation.browse')} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  </section>;
}
