'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowUpRightIcon, BellIcon, BookmarkIcon, BuildingLibraryIcon, BuildingOffice2Icon,
  CalendarDaysIcon, ChartBarIcon, CheckBadgeIcon, CheckCircleIcon, DocumentTextIcon,
  LightBulbIcon, LockClosedIcon, MapPinIcon, NewspaperIcon, PlayCircleIcon,
  Squares2X2Icon, UserGroupIcon, ListBulletIcon,
} from '@heroicons/react/24/outline';

const categories = {
  participation: {
    color: 'bg-[#f9e9df] text-blue-600',
    items: [
      ['suggestions', '/suggestions', LightBulbIcon],
      ['polls', '/polls', ChartBarIcon, 2],
      ['progress', '/progress', ListBulletIcon],
      ['parliament', '/civic-questions', BuildingLibraryIcon],
    ],
  },
  information: {
    color: 'bg-[#e2edf2] text-[#35617a]',
    items: [
      ['news', '/news', NewspaperIcon, 1],
      ['articles', '/articles', DocumentTextIcon],
      ['videos', '/videos', PlayCircleIcon, 5],
      ['calendar', '/calendar', CalendarDaysIcon],
    ],
  },
  community: {
    color: 'bg-[#e3eee6] text-[#38634f]',
    items: [
      ['locations', '/locations', MapPinIcon, 3],
      ['people', '/users', UserGroupIcon],
      ['organizations', '/organizations', BuildingOffice2Icon],
      ['recognition', '/worthy-citizens', CheckBadgeIcon, 4],
    ],
  },
  personal: {
    color: 'bg-[#ede8f5] text-[#655184]',
    items: [
      ['following', '/following', BellIcon],
      ['bookmarks', '/bookmarks', BookmarkIcon, 6],
      ['votes', '/my-votes', CheckCircleIcon],
    ],
  },
};

const filters = ['all', ...Object.keys(categories)];
// Preserve links to the headings on the previous features page.
const features = Object.entries(categories).flatMap(([category, { color, items }]) =>
  items.map(([key, href, Icon, legacy]) => ({
    category, color, key, href, Icon, id: legacy ? `reading-section-${legacy}` : undefined,
  })),
);

export default function FeatureDirectory() {
  const t = useTranslations('platformFeatures');
  const [active, setActive] = useState('all');
  const visible = features.filter(item => active === 'all' || item.category === active);

  return (
    <section aria-label={t('filter')}>
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-brand-border pb-3 md:mb-6 md:pb-0">
        <select aria-label={t('filter')} value={active} onChange={event => setActive(event.target.value)}
          className="min-h-11 min-w-0 rounded-xl border border-brand-border bg-white px-3 font-semibold text-blue-700 md:hidden">
          {filters.map(key => <option key={key} value={key}>{t(`categories.${key}`)}</option>)}
        </select>
        <div className="hidden gap-6 md:flex lg:gap-9">
          {filters.map(key => (
            <button type="button" key={key} aria-pressed={key === active} onClick={() => setActive(key)}
              className="-mb-px flex min-h-12 items-center gap-2 border-b-2 border-transparent text-sm font-semibold text-gray-600 transition-colors hover:text-blue-600 aria-pressed:border-copper aria-pressed:text-blue-600 lg:text-base">
              {key === 'all' && <Squares2X2Icon aria-hidden="true" className="h-5 w-5" />}
              {t(`categories.${key}`)}
            </button>
          ))}
        </div>
        <span role="status" className="shrink-0 text-sm text-gray-600">{t('count', { count: visible.length })}</span>
      </div>
      <ul className={`grid gap-3 sm:grid-cols-2 sm:gap-4 ${visible.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {visible.map(({ category, color, key, href, Icon, id }) => (
          <li key={key} id={id} className="scroll-mt-14">
            <Link href={href} className="group relative flex h-full items-start gap-3 rounded-2xl border border-brand-border bg-white p-4 transition-colors hover:border-copper focus-visible:border-copper sm:flex-col sm:gap-4 sm:p-5 lg:p-6">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${color}`}>
                <Icon aria-hidden="true" className="h-6 w-6" />
              </span>
              <ArrowUpRightIcon aria-hidden="true" className="absolute right-4 top-4 h-4 w-4 text-blue-400 group-hover:text-blue-600 sm:right-5 sm:top-8 sm:h-5 sm:w-5 lg:right-6 lg:top-9" />
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h2 className="flex items-center gap-2 pr-5 font-semibold leading-snug group-hover:text-blue-600 sm:pr-0 sm:text-lg">
                  {t(`items.${key}.title`)}
                  {category === 'personal' && (
                    <span title={t('signIn')}>
                      <LockClosedIcon aria-hidden="true" className="h-4 w-4 text-gray-500" />
                      <span className="sr-only">{t('signIn')}</span>
                    </span>
                  )}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{t(`items.${key}.description`)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
