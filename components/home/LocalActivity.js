'use client';

import Link from 'next/link';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, ChartBarIcon, ChatBubbleLeftRightIcon, NewspaperIcon } from '@heroicons/react/24/outline';
import { homepageAPI } from '@/lib/api';
import { idSlug } from '@/lib/utils/slugify';
import { useAsyncData } from '@/hooks/useAsyncData';
import HomepageSection from '@/components/HomepageSection';

const sections = ['latestNews', 'latestArticles', 'suggestions', 'polls'];
const entryLimit = 3;
const entryTypes = {
  latestNews: { group: 'editorial', kind: 'news', action: 'read', icon: NewspaperIcon, path: '/news' },
  latestArticles: { group: 'editorial', kind: 'article', action: 'read', icon: NewspaperIcon, path: '/articles' },
  suggestions: { group: 'suggestions', kind: 'proposal', action: 'view_proposal', icon: ChatBubbleLeftRightIcon, path: '/suggestions' },
  polls: { group: 'polls', kind: 'poll', action: 'view_poll', icon: ChartBarIcon, path: '/polls' },
};
const proposalKinds = { problem: 'problem', problem_request: 'question', location_suggestion: 'place' };
const proposalActions = { problem: 'view_problem', question: 'view_question', place: 'view_place' };
const newestFirst = (a, b) => (b.date || 0) - (a.date || 0);

function recentActivity(data) {
  const candidates = sections.flatMap(section => (data?.[section] || []).map(item => ({
    item,
    section,
    date: Date.parse(section === 'latestNews' ? item.newsApprovedAt || item.createdAt : item.createdAt),
  }))).sort(newestFirst);

  const byType = new Map();
  for (const entry of candidates) {
    const { group } = entryTypes[entry.section];
    if (!byType.has(group)) byType.set(group, entry);
  }
  const otherEntries = candidates.filter(entry => entry !== byType.get(entryTypes[entry.section].group));
  return [...byType.values(), ...otherEntries].slice(0, entryLimit).sort(newestFirst);
}

export default function LocalActivity({ location, locationId }) {
  const tHome = useTranslations('home');
  const t = key => tHome(`local_activity.${key}`);
  const format = useFormatter();
  const locale = useLocale();
  const place = (locale === 'el' && location?.name_local) || location?.name || location?.name_local;
  const { data, loading, error, refetch } = useAsyncData(async () => {
    const response = await homepageAPI.get(locationId, sections);
    if (!response?.success) throw new Error('Local activity unavailable');
    return response;
  }, [locationId]);
  return <HomepageSection
    title={place ? `${t('title')} · ${place}` : t('title')}
    linkHref={`/locations/${location?.slug || locationId}`}
    linkLabel={t('view_area')}
    loading={loading}
    error={Boolean(error) || sections.some(section => data?.errors?.[section])}
    onRetry={() => refetch()}
    items={recentActivity(data?.data)}
    emptyTitle={t('empty_title')}
    emptyDescription={t('empty_description')}
    skeletonType="list"
    renderItems={items => (
      <ul className="divide-y divide-brand-border rounded-2xl border border-brand-border bg-white shadow-sm">
        {items.map(({ section, item, date }) => {
          const { kind, action, icon: Icon, path } = entryTypes[section];
          const isProposal = section === 'suggestions';
          const label = isProposal ? proposalKinds[item.type] || kind : kind;
          const actionLabel = proposalActions[label] || action;
          const href = `${path}/${isProposal ? item.id : idSlug(item.id, item.title)}`;

          return (
            <li key={href}>
              <Link href={href} className="group grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 rounded-xl px-4 py-3.5 hover:bg-ivory focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-copper sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4 sm:px-5">
                <span className="row-span-2 grid h-9 w-9 place-items-center rounded-lg bg-ivory text-copper sm:row-span-1">
                  <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
                    <span className="font-semibold text-copper">{t(label)}</span>
                    {Number.isFinite(date) && <time dateTime={new Date(date).toISOString()}>{format.dateTime(date, { dateStyle: 'medium', timeZone: 'Europe/Athens' })}</time>}
                  </p>
                  <h3 className="mt-1 break-words font-semibold leading-snug text-charcoal group-hover:text-copper">{item.title}</h3>
                </div>
                <span className="col-start-2 inline-flex items-center gap-1.5 text-sm font-semibold text-copper sm:col-start-3 sm:pl-4">
                  {t(actionLabel)}<ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    )}
  />;
}
