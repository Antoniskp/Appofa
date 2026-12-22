import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRightIcon, ChatBubbleLeftRightIcon, DocumentTextIcon, MapPinIcon, IdentificationIcon, MagnifyingGlassIcon, ScaleIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { publicPageMetadata } from '@/lib/route-metadata';
import FormationActions from './FormationActions';

export const generateMetadata = publicPageMetadata('politicalLeaders.title', 'politicalLeaders.intro', '/political-leaders');

const sections = [
  {
    heading: 'programme',
    items: [
      { key: 'policies', href: '/positions', Icon: ScaleIcon, more: '/organizations' },
      { key: 'proposal', href: '/suggestions/new', Icon: DocumentTextIcon },
      { key: 'candidates', href: '/elections/political-parties', Icon: IdentificationIcon, more: '/candidates' },
    ],
  },
  {
    heading: 'research',
    items: [
      { key: 'issues', href: '/map?layer=issues', Icon: MapPinIcon },
      { key: 'poll', href: '/polls/create', Icon: ChatBubbleLeftRightIcon },
      { key: 'people', href: '/users', Icon: MagnifyingGlassIcon },
    ],
  },
];

function Assembly() {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 180" className="mx-auto w-full max-w-xs">
      <g fill="none" strokeLinecap="round" strokeWidth="11" strokeDasharray="0.05 0.95">
        {[166, 147, 128, 109, 90].map((radius, index) => (
          <path key={radius} d={`M${180 - radius} 172 a${radius} ${radius} 0 0 1 ${2 * radius} 0`}
            pathLength={Math.round(Math.PI * radius / 18) + 0.05}
            stroke="currentColor" className={['text-blue-400', 'text-blue-300', 'text-sand', 'text-blue-300', 'text-blue-400'][index]} />
        ))}
      </g>
      <UserGroupIcon x="141" y="103" width="78" height="78" className="text-ivory" />
    </svg>
  );
}

export default async function PoliticalLeadersPage() {
  const t = await getTranslations('politicalLeaders');
  const platform = await getTranslations('platformGuide');

  return (
    <div className="bg-ivory text-charcoal">
      <div className="app-container max-w-6xl py-8 sm:py-12">
        <Link href="/invitations" className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">← {platform('pages.invitations.title')}</Link>
        <header className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
          <div>
            <p className="font-semibold text-blue-600">{t('title')}</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl sm:leading-tight">{t('headline')}</h1>
            <p className="mt-5 max-w-2xl text-lg leading-8">{t('intro')}</p>
            <p className="mt-3 max-w-2xl leading-7 text-blue-800">{t('invitation')}</p>
            <FormationActions />
          </div>

          <section aria-labelledby="dream-team" className="rounded-3xl bg-charcoal p-6 text-ivory sm:p-8">
            <Assembly />
            <h2 id="dream-team" className="my-5 text-center text-3xl font-semibold tracking-tight">Dream Team</h2>
            {['explore', 'results'].map(tab => (
              <Link key={tab} href={`/dream-team/gr?tab=${tab}`}
                className="flex items-center justify-between gap-3 border-t border-white/25 py-3 font-semibold hover:underline">
                {t(tab)} <ArrowRightIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-sand" />
              </Link>
            ))}
            <p className="mt-2 text-sm leading-6 text-sand">{t('advisory')}</p>
          </section>
        </header>

        {sections.map(({ heading, items }) => (
          <section key={heading} aria-labelledby={heading} className="mt-10 border-t border-brand-border pt-8 sm:mt-14">
            <h2 id={heading} className="text-2xl font-semibold sm:text-3xl">{t(heading)}</h2>
            <div className="mt-6 grid gap-7 md:grid-cols-3">
              {items.map(({ key, href, Icon, more }) => (
                <div key={key} className="flex flex-col items-start">
                  <Icon aria-hidden="true" className="h-7 w-7 text-copper" />
                  <h3 className="mt-3 text-xl font-semibold">{t(`${key}.title`)}</h3>
                  <p className="mb-2 mt-2 leading-7 text-blue-800">{t(`${key}.detail`)}</p>
                  <Link href={href} className="mt-auto inline-flex min-h-11 items-center gap-2 font-semibold text-blue-700 hover:underline">
                    {t(`${key}.action`)} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                  </Link>
                  {more && (
                    <Link href={more} className="inline-flex min-h-11 items-center text-blue-700 underline underline-offset-4">
                      {t(`${key}.more`)}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
        <section className="mt-10 rounded-2xl bg-sand p-6 sm:p-8">
          <h2 className="text-2xl font-semibold">{t('exampleTitle')}</h2>
          <p className="mt-3 max-w-3xl leading-7">{t('example')}</p>
          <p className="mt-4 text-sm leading-6 text-blue-800">{t('participation')}</p>
        </section>
        <aside className="mt-8 border-t border-brand-border pt-5 text-sm leading-6">
          {t('independence')}{' '}
          <Link href="/founding-initiative" className="font-semibold text-blue-700 underline underline-offset-4">{t('initiative')}</Link>
        </aside>
      </div>
    </div>
  );
}
