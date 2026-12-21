'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { HandThumbUpIcon, LightBulbIcon, ClipboardDocumentCheckIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { useAsyncData } from '@/hooks/useAsyncData';
import { suggestionAPI } from '@/lib/api/suggestions';
import { formatDate } from '@/lib/utils/formatDate';
import { getDisplayName, getProfileHref } from './LocationCandidatesTab';

function SummaryList({ icon: Icon, title, rows, empty }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 font-semibold text-slate-950">
        <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-blue-700" />{title}
      </h3>
      {rows.length ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {rows.map(row => (
            <li key={row.id}>
              <Link href={row.href} className="group block min-h-11 rounded py-2 text-sm [overflow-wrap:anywhere]">
                <span className="line-clamp-2 font-semibold text-blue-800 group-hover:underline">{row.title}</span>
                <span className="mt-1 line-clamp-2 text-slate-600">{row.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-sm text-slate-600">{empty}</p>}
    </div>
  );
}

export function useMunicipalOverview(locationId, refreshKey) {
  return useAsyncData(async () => {
    if (!locationId) return null;
    const result = await suggestionAPI.getMunicipalActivity(locationId, { view: 'overview' });
    if (!result?.success) throw new Error('Overview unavailable');
    return result.data;
  }, [locationId, refreshKey]);
}

function OverviewContent({ overview, children }) {
  const t = useTranslations('municipality');
  if (overview.loading) return <p role="status">{t('loadingActivity')}</p>;
  if (overview.error) return (
    <div role="status" className="text-sm text-slate-600">
      {t('activityError')}
      <button type="button" className="ml-3 min-h-11 font-semibold text-blue-700 hover:underline" onClick={() => overview.refetch()}>{t('retry')}</button>
    </div>
  );
  return overview.data ? children(overview.data) : null;
}

export default function MunicipalOverview({ overview }) {
  const t = useTranslations('municipality');
  const progress = useTranslations('democracy');
  const locale = useLocale();
  return (
    <section aria-labelledby="municipal-overview-title"
      className="mb-6 scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="municipal-overview-title" className="text-xl font-semibold text-slate-950">{t('overview')}</h2>
        <a href="#location-issues" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">{t('allActivity')} →</a>
      </div>
      <OverviewContent overview={overview}>
        {data => (
          <div className="grid gap-3 md:grid-cols-3">
            <SummaryList icon={HandThumbUpIcon} title={t('supported')} empty={t('noSupport')}
              rows={data.issues.map(item => ({
                id: item.id, href: `/suggestions/${item.id}`, title: item.title,
                detail: t('support', { count: Number(item.support) }),
              }))} />
            <SummaryList icon={LightBulbIcon} title={t('solutions')} empty={t('noSolutions')}
              rows={data.solutions.map(item => ({
                id: item.id, href: `/suggestions/${item.suggestionId}#solution-${item.id}`,
                title: item.excerpt, detail: item.suggestion.title,
              }))} />
            <SummaryList icon={ClipboardDocumentCheckIcon} title={t('projects')} empty={t('noProjects')}
              rows={data.projects.map(item => ({
                id: item.id, href: `/suggestions/${item.id}#proposal-progress`, title: item.title,
                detail: `${progress('stage_' + item.stage)} · ${formatDate(item.updatedAt, locale)}`,
              }))} />
          </div>
        )}
      </OverviewContent>
    </section>
  );
}

export function MunicipalOrganizations({ overview }) {
  const t = useTranslations('municipality');
  return (
    <section id="location-organizations" aria-labelledby="municipal-organizations-title"
      className="mb-6 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id="municipal-organizations-title" className="text-xl font-semibold text-slate-950">{t('organizations')}</h2>
      <OverviewContent overview={overview}>
        {data => data.organizations.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {data.organizations.map(org => (
              <li key={org.slug} className="min-w-0">
                <Link href={`/organizations/${org.slug}`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-blue-800 hover:underline [overflow-wrap:anywhere]">{org.name}</Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-sm text-slate-600">{t('noOrganizations')}</p>}
      </OverviewContent>
    </section>
  );
}

export function MunicipalCandidates({ location, candidates }) {
  const t = useTranslations('municipality');
  const tc = useTranslations('candidates');
  const registrations = candidates.filter(item => item.status === 'approved' && item.candidate);
  return (
    <div>
      <SummaryList icon={UserGroupIcon} title={t('registrations')} empty={t('noCandidates')}
        rows={registrations.slice(0, 3).map(item => ({
          id: item.id, href: getProfileHref(item.candidate), title: getDisplayName(item.candidate, tc('card.candidate_fallback')),
          detail: [item.positionTitle || tc('position_types.' + item.positionType), item.electionCycle].filter(Boolean).join(' · '),
        }))} />
      {registrations.length > 3 && <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline"
        href={`/locations/${location.slug || location.id}?tab=candidates#location-content`}>{t('allCandidates')} →</Link>}
    </div>
  );
}
