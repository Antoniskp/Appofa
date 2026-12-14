import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, MapIcon,
} from '@heroicons/react/24/outline';
import { publicPageMetadata } from '@/lib/route-metadata';
import FeatureDirectory from './FeatureDirectory';

export const generateMetadata = publicPageMetadata(
  'platformGuide.pages.features.title', 'platformFeatures.intro', '/platform/features',
);

const guides = [
  ['voting', '/platform/participation'],
  ['roles', '/platform/roles', 'reading-section-7'],
  ['security', '/platform/security', 'reading-section-8'],
];

export default function FeaturesPage() {
  const t = useTranslations('platformFeatures');
  const guide = useTranslations('platformGuide');
  const actions = useTranslations('homeActions');
  const nav = useTranslations('nav');

  return (
    <div className="app-container pb-12">
      <header className="grid items-center gap-6 pb-5 pt-4 sm:pb-8 sm:pt-7 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <Link href="/platform" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-600 hover:underline">
            <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" />
            {guide('guide')}
          </Link>
          <h1 className="mt-1 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl xl:text-[2.75rem]">
            {t('title')}
          </h1>
          <p className="mt-3 max-w-xl leading-relaxed text-gray-700 sm:text-lg">{t('intro')}</p>
          <div className="mt-5 grid grid-cols-[1.25fr_1fr] gap-2 sm:mt-6 sm:flex sm:gap-3">
            <Link href="/suggestions/new" className="btn-primary bg-blue-600 px-3 text-sm hover:bg-blue-700 sm:px-5">
              <span className="sm:hidden">{actions('newProposal')}</span>
              <span className="hidden sm:inline">{guide('suggest')}</span>
              <ArrowRightIcon aria-hidden="true" className="hidden h-4 w-4 sm:block" />
            </Link>
            <Link href="/map" className="btn-secondary px-3 text-sm sm:px-5">
              <MapIcon aria-hidden="true" className="h-5 w-5 text-copper" />
              <span className="sm:hidden">{nav('map')}</span>
              <span className="hidden sm:inline">{t('map')}</span>
            </Link>
          </div>
        </div>
        <div aria-hidden="true" className="hidden aspect-[2/1] bg-[url('/images/platform-town.svg')] bg-contain bg-center bg-no-repeat lg:block" />
      </header>

      <FeatureDirectory />

      <nav aria-label={t('guides')} className="mt-8 flex flex-col gap-x-7 border-t border-brand-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
        <h2 className="py-2 font-semibold">{t('guides')}</h2>
        {guides.map(([key, href, id]) => (
          <Link key={href} id={id} href={href} className="inline-flex min-h-11 scroll-mt-14 items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline">
            {guide(`pages.${key}.title`)}
            <ArrowUpRightIcon aria-hidden="true" className="h-4 w-4" />
          </Link>
        ))}
      </nav>
    </div>
  );
}
