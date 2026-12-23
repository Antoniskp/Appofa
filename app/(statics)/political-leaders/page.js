import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRightIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { publicPageMetadata } from '@/lib/route-metadata';
import FormationActions from './FormationActions';

export const generateMetadata = publicPageMetadata('politicalLeaders.title', 'politicalLeaders.intro', '/political-leaders');

const questions = [
  ['team', '/users', '/candidates'],
  ['programme', '/suggestions/new', '/positions'],
  ['research', '/map?layer=issues', '/polls/create'],
  ['accountability', '/progress', '/suggestions'],
];
const steps = [
  ['identify', '/map?layer=issues'],
  ['ask', '/polls/create'],
  ['propose', '/suggestions/new'],
  ['report', '/progress'],
];
const container = 'app-container max-w-6xl py-10 sm:py-14';
const heading = 'text-balance text-2xl font-bold tracking-tight sm:text-3xl';
const action = 'inline-flex min-h-11 items-center gap-2 font-semibold text-blue-700 hover:underline';
const arrow = <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0" />;

function Assembly() {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 180" className="w-20 shrink-0 sm:w-28">
      <g fill="none" strokeLinecap="round" strokeWidth="14" strokeDasharray="0.05 0.95">
        {[166, 136, 106].map(radius => (
          <path key={radius} d={`M${180 - radius} 172 a${radius} ${radius} 0 0 1 ${2 * radius} 0`}
            pathLength={Math.round(Math.PI * radius / 24) + 0.05}
            stroke="currentColor" className={radius === 136 ? 'text-sand' : 'text-blue-400'} />
        ))}
      </g>
      <UserGroupIcon x="141" y="95" width="78" height="78" />
    </svg>
  );
}

export default async function PoliticalLeadersPage() {
  const t = await getTranslations('politicalLeaders');
  const platform = await getTranslations('platformGuide');

  return (
    <div className="bg-ivory text-charcoal">
      <header className="app-container max-w-6xl pb-10 pt-3 sm:pb-14 sm:pt-6">
        <Link href="/invitations" className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">← {platform('pages.invitations.title')}</Link>
        <div className="grid items-center gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
          <div>
            <p className="text-sm font-semibold text-blue-700 sm:text-base">{t('title')}</p>
            <h1 className="mt-3 text-balance text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{t('headline')}</h1>
            <p className="mt-4 text-pretty text-lg font-semibold leading-7">{t('invitation')}</p>
            <p className="mb-5 mt-2 leading-7 text-blue-800">{t('intro')}</p>
            <FormationActions />
            <Link href="/dream-team/gr?tab=results" className={action}>{t('results')} {arrow}</Link>
          </div>
          <section aria-labelledby="dream-team" className="rounded-3xl bg-charcoal p-5 text-ivory sm:p-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-sand">Dream Team</p>
                <h2 id="dream-team" className="text-xl font-semibold sm:text-2xl">{t('cabinet')}</h2>
              </div>
              <Assembly />
            </div>
            <FormationActions variant="preview" />
          </section>
        </div>
      </header>

      <section className="bg-white" aria-label={t('questions')}>
        <div className={`${container} grid gap-8 sm:grid-cols-2 lg:grid-cols-4`}>
          {questions.map(([key, href, more], index) => (
            <div key={key} className="flex flex-col items-start">
              <span aria-hidden="true" className="mb-3 w-full border-b border-brand-border pb-2 text-lg font-bold text-blue-700">0{index + 1}</span>
              <h2 id={key} className="text-balance text-xl font-bold sm:min-h-14">{t(`${key}.title`)}</h2>
              <p className="mb-3 mt-2 leading-7 text-blue-800">{t(`${key}.detail`)}</p>
              <Link href={href} className={`mt-auto ${action}`}>{t(`${key}.action`)} {arrow}</Link>
              <Link href={more} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{t(`${key}.more`)}</Link>
            </div>
          ))}
        </div>
      </section>

      <section className={container}>
        <h2 className={heading}>{t('examples')}</h2>
        {['bus', 'healthcare'].map(key => (
          <article key={key} className="mt-7">
            <h3 className="text-pretty text-lg font-semibold sm:text-xl">{t(`${key}.title`)}</h3>
            <ol className="mt-4 grid divide-y divide-brand-border rounded-2xl border border-brand-border bg-white md:grid-cols-4 md:divide-x md:divide-y-0">
              {steps.map(([step, href], index) => (
                <li key={step}>
                  <Link href={href} className="group block h-full p-4 hover:bg-sand/30 sm:p-5">
                    <span className="flex items-center justify-between font-semibold text-blue-700 group-hover:underline">
                      {index + 1}. {t(step)} {arrow}
                    </span>
                    <span className="mt-1 block leading-6">{t(`${key}.${step}`)}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>

      <section className="bg-white">
        <div className={container}>
          <h2 className={heading}>{t('equal')}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2 md:gap-12">
            <div>
              <h3 className="text-lg font-semibold">{t('official')}</h3>
              <p className="mt-2 leading-7">{t('verification')}</p>
              <Link href="/elections/political-parties" className={action}>{t('parties')} {arrow}</Link>
            </div>
            <div>
              <h3 className="text-lg font-semibold">{t('votes')}</h3>
              <p className="mt-2 leading-7">{t('counting')} {t('advisory')} {t('participation')}</p>
              <Link href="/dream-team/gr?tab=explore" className={action}>{t('explore')} {arrow}</Link>
            </div>
          </div>
          <p className="mt-5 border-t border-brand-border pt-5 text-sm leading-6">{t('independence')}{' '}
            <Link href="/founding-initiative" className="font-semibold text-blue-700 underline underline-offset-4">{t('initiative')}</Link>
          </p>
        </div>
      </section>

      <section className="bg-charcoal text-center text-ivory">
        <div className={container}>
          <h2 className={heading}>{t('open')}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-lg leading-7">{t('closing')}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
            <FormationActions variant="start" />
            <Link href="/elections/political-parties?claim=1#party-claim" className="inline-flex min-h-11 items-center gap-2 font-semibold text-sand hover:underline">{t('represent')} {arrow}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
