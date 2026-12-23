import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowRightIcon, ArrowUpRightIcon, ChartBarIcon, ChatBubbleLeftRightIcon,
  MapPinIcon, NewspaperIcon,
} from '@heroicons/react/24/outline';
import UserAvatar from '@/components/user/UserAvatar';
import { publicPageMetadata } from '@/lib/route-metadata';
import { Contributors, ContributorList, creator, repository } from './Contributors';

export const generateMetadata = publicPageMetadata('aboutPage.title', 'aboutPage.description', '/about');

const actions = [
  ['news', '/news', NewspaperIcon],
  ['ideas', '/suggestions', ChatBubbleLeftRightIcon],
  ['polls', '/polls', ChartBarIcon],
];

const textLink = 'inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-600 underline-offset-4 hover:underline';
const heading = 'text-2xl font-semibold tracking-tight sm:text-3xl';

function People() {
  const t = useTranslations('aboutPage');
  return (
    <aside id="reading-section-5" aria-labelledby="creator" className="min-w-0 rounded-2xl border border-brand-border bg-ivory px-5 py-5 sm:px-7 sm:py-6">
      <h2 id="creator" className="text-sm font-semibold text-blue-600">{t('creator')}</h2>
      <Link href="/users/Antonis" className="group mt-4 flex flex-wrap items-center gap-4">
        <UserAvatar user={creator} size="h-20 w-20" textSize="text-2xl" />
        <div className="min-w-0 flex-1 basis-44">
          <h3 className="break-words text-xl font-semibold leading-snug">{t('name')}</h3>
          <p className="mt-1 text-sm text-stone-600">@Antonis</p>
          <span className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-blue-600 underline-offset-4 group-hover:underline">
            {t('profile')} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
      </Link>
      <div id="reading-section-6" className="mt-5 border-t border-brand-border pt-5">
        <h2 className="text-base font-semibold">{t('code')}</h2>
        <Suspense fallback={<ContributorList />}>
          <Contributors />
        </Suspense>
        <a href={`${repository}/graphs/contributors`} className={textLink}>
          {t('all')} <ArrowUpRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
        <p className="mt-1 text-sm leading-6 text-stone-600">{t('license')}{' '}
          <a href={repository} className="font-semibold text-blue-600 underline underline-offset-4">{t('repo')}</a>
        </p>
      </div>
    </aside>
  );
}

export default function AboutPage() {
  const t = useTranslations('aboutPage');

  return (
    <>
      <header className="app-container grid items-center gap-6 py-8 sm:py-12 md:grid-cols-2 lg:gap-10 lg:py-14">
        <div>
          <p className="flex items-center gap-3 text-sm font-semibold text-blue-600">
            <span className="h-px w-9 bg-copper" aria-hidden="true" />{t('title')}
          </p>
          <h1 className="mt-4 text-[clamp(2rem,9vw,3rem)] font-semibold leading-[1.13] tracking-[-0.04em] md:text-[min(4.5vw,3.75rem)]">
            {t('question')}{' '}<span className="block text-blue-600">{t('place')}</span>
          </h1>
          <p className="mt-5 max-w-xl leading-7 text-stone-700 lg:text-lg lg:leading-8">{t('intro')}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 lg:mt-8 lg:gap-x-6">
            <Link href="/locations" className="btn-primary bg-blue-600 px-3 text-sm hover:bg-blue-700 lg:px-5">
              <MapPinIcon className="h-5 w-5" aria-hidden="true" />{t('area')}
            </Link>
            <Link href="/platform" className={textLink}>
              {t('guide')} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <Image src="/images/branding/about-square.webp" width={1536} height={1024} alt=""
          sizes="(min-width: 1280px) 588px, (min-width: 768px) 47vw, 100vw"
          loading="eager" className="mx-auto w-full max-w-lg md:max-w-none" />
      </header>

      <div className="border-y border-brand-border bg-white">
        <div className="app-container grid items-center gap-7 py-9 sm:py-14 lg:grid-cols-[1.25fr_1fr] lg:gap-16 xl:gap-24">
          <section aria-labelledby="reading-section-1">
            <h2 id="reading-section-1" className={`${heading} scroll-mt-24`}>{t('story')}</h2>
            <p className="mt-5 text-lg leading-8 text-stone-800">{t('motivation')}</p>
            <p id="reading-section-2" className="mt-4 leading-7 text-stone-700">{t('purpose')}</p>
            <p id="reading-section-7" className="mt-4 leading-7 text-stone-700">
              {t('history')}{' '}
              <Link href="/organizations/apofasi?tab=tab_finances" className="font-semibold text-blue-600 underline underline-offset-4">
                {t('expenses')}
              </Link>
            </p>
            <p className="mt-4 leading-7 text-stone-700">{t('personalInvite')}</p>
            <p className="mt-4 font-semibold">{t('name')}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href="/contact#contact-form" className="btn-primary text-sm">{t('note.contact')}</Link>
              <Link href="/mission" className={textLink}>
                {t('mission')} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
          <People />
        </div>
      </div>

      <section className="app-container py-9 sm:py-14" aria-labelledby="reading-section-3">
        <h2 id="reading-section-3" className={heading}>{t('participate')}</h2>
        <div className="mt-7 grid gap-6 md:grid-cols-3 md:gap-9">
          {actions.map(([key, href, Icon]) => (
            <div key={key} className="flex flex-col items-start">
              <h3 className="flex items-center gap-3 text-xl font-semibold">
                <Icon className="h-7 w-7 shrink-0 text-copper" aria-hidden="true" />{t(`${key}.title`)}
              </h3>
              <p className="mb-2 mt-3 flex-1 leading-7 text-stone-700">{t(`${key}.body`)}</p>
              <Link href={href} className={textLink}>
                {t(`${key}.action`)} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>
        <div id="reading-section-4" className="mt-5 flex flex-wrap gap-x-7 border-t border-brand-border pt-3">
          <Link className={textLink} href="/transparency">{t('transparency')}</Link>
          <Link className={textLink} href="/rules">{t('rules')}</Link>
        </div>
      </section>

      <div id="reading-section-8" className="app-container pb-10 sm:pb-16">
        <section className="flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-[#163d40] p-6 text-white sm:p-10" aria-labelledby="reading-section-9">
          <div className="max-w-xl">
            <h2 id="reading-section-9" className={heading}>{t('join')}</h2>
            <p className="mt-3 leading-7 text-ivory">{t('invite')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/contribute" className="btn-secondary text-sm">{t('contribute')}</Link>
            <Link href="/contact" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline">
              {t('contact')} <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
