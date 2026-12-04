'use client';

import Link from 'next/link';
import { FeaturedLivePoll } from '@/components/layout/HomeHero';
import PolicyQuiz from './PolicyQuiz';

const card = 'rounded-xl border border-gray-200 bg-white p-5 text-charcoal';
const label = 'mb-3 text-xs font-bold uppercase tracking-widest text-copper';
const button = 'inline-flex min-h-11 items-center rounded-lg border border-current px-4 text-sm font-semibold';

export default function ParticipationRow({ user, featuredPoll, featuredPollLoading }) {
  return <section aria-label="Συμμετοχή και επικαιρότητα" className="app-container grid gap-4 py-6 lg:grid-cols-2">
    <PolicyQuiz />
    {featuredPoll || featuredPollLoading
      ? <div className="rounded-xl bg-slate-900 text-white"><FeaturedLivePoll poll={featuredPoll} loading={featuredPollLoading} user={user} /></div>
      : <article className={card}><p className={label}>Ψηφοφορίες</p><h2 className="mb-4 text-xl font-bold">Σε ποια θέματα θέλεις να ψηφίσεις;</h2><Link className={button} href="/polls">Δες τις ψηφοφορίες</Link></article>}
  </section>;
}
