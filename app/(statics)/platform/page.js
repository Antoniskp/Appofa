import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import {
  ArrowRightIcon, BellIcon, ChatBubbleLeftRightIcon, CheckCircleIcon,
  ChevronDownIcon, LightBulbIcon, MapPinIcon, NewspaperIcon,
} from '@heroicons/react/24/outline';
import PlatformDirectory from './PlatformDirectory';

export async function generateMetadata() {
  const t = await getTranslations('platformGuide');
  return {
    title: t('title'),
    description: t('intro'),
    alternates: { canonical: '/platform' },
    openGraph: { title: t('title'), description: t('intro'), url: '/platform' },
  };
}

const steps = [
  ['read', '/news', NewspaperIcon],
  ['propose', '/suggestions/new', LightBulbIcon],
  ['discuss', '/suggestions', ChatBubbleLeftRightIcon],
  ['vote', '/polls', CheckCircleIcon],
  ['follow', '/following', BellIcon],
];

function ParticipationSteps() {
  const t = useTranslations('platformGuide');
  const links = (
    <ol className="grid gap-1 md:grid-cols-5 lg:grid-cols-[1.1fr_1fr_1fr_1fr_1.35fr]">
      {steps.map(([key, href, Icon], index) => (
        <li key={key} className="relative">
          <Link href={href} className="flex h-full min-h-12 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-ivory hover:text-blue-700 md:flex-col md:gap-1 md:text-center lg:flex-row lg:justify-center lg:gap-3 lg:py-4 xl:text-base">
            <Icon className="h-6 w-6 shrink-0 text-copper" aria-hidden="true" />
            {t(`steps.${key}`)}
          </Link>
          {index < steps.length - 1 && (
            <ArrowRightIcon className="absolute right-0 top-1/2 hidden h-4 w-4 -translate-y-1/2 translate-x-1/2 text-blue-400 md:block" aria-hidden="true" />
          )}
        </li>
      ))}
    </ol>
  );
  return (
    <nav aria-label={t('journey')} className="rounded-2xl border border-brand-border bg-white p-2">
      <details className="group md:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          {t('journey')}
          <ChevronDownIcon aria-hidden="true" className="h-4 w-4 text-copper group-open:rotate-180" />
        </summary>
        {links}
      </details>
      <div className="hidden md:block">{links}</div>
    </nav>
  );
}

export default function PlatformPage() {
  const t = useTranslations('platformGuide');
  return (
    <div className="app-container pb-12">
      <header className="relative py-6 sm:py-10 lg:py-12">
        <div className="lg:w-[62%]">
          <p className="flex items-center gap-3 text-sm font-semibold text-blue-600">
            <span className="h-px w-8 bg-copper" aria-hidden="true" />{t('guide')}
          </p>
          <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl xl:text-[2.75rem]">{t('title')}</h1>
          <p className="mt-3 max-w-xl leading-relaxed text-gray-700 sm:text-lg">{t('intro')}</p>
          <div className="mt-5 grid grid-cols-2 gap-2 text-center sm:mt-6 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <Link href="/polls" className="btn-primary bg-blue-600 px-2 text-sm hover:bg-blue-700 sm:px-4">
              {t('polls')} <ArrowRightIcon className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            </Link>
            <Link href="/suggestions/new" className="btn-secondary px-2 text-sm sm:px-4">{t('suggest')}</Link>
            <Link href="/locations" className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 px-2 text-sm font-semibold text-blue-700 hover:underline">
              <MapPinIcon className="h-5 w-5" aria-hidden="true" />{t('area')}
            </Link>
          </div>
        </div>
        <div aria-hidden="true" className="absolute inset-y-5 right-0 hidden w-[37%] bg-[url('/images/citizen-help.svg')] bg-contain bg-center bg-no-repeat lg:block" />
      </header>
      <ParticipationSteps />
      <PlatformDirectory />
    </div>
  );
}
