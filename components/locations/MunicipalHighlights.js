import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { currentLocationAnnouncements } from '@/lib/utils/locationActivity';
import { formatDate, formatDateTime } from '@/lib/utils/formatDate';
import { idSlug } from '@/lib/utils/slugify';

export default function MunicipalHighlights({ location, sections, polls, news, agenda, loading, onRetry }) {
  const t = useTranslations('municipality');
  const locale = useLocale();
  const now = Date.now();
  const base = `/locations/${location.slug || location.id}`;
  const [notice] = currentLocationAnnouncements(sections.flatMap(section =>
    section.isPublished && section.type === 'announcements' ? section.content?.items || [] : []
  ), now);
  const votes = polls
    .filter(poll => ['active', 'open'].includes(poll.status) && (!poll.deadline || Date.parse(poll.deadline) > now))
    .sort((a, b) => (Date.parse(a.deadline) || Infinity) - (Date.parse(b.deadline) || Infinity))
    .slice(0, 3);
  const events = agenda.entries.filter(entry => entry.status !== 'cancelled').slice(0, 3);
  const story = news[0];
  const rows = [
    notice && { kind: 'notice', title: notice.title, href: '#location-announcements', at: notice.startsAt },
    ...votes.map(vote => ({ kind: 'activeVote', title: vote.title, href: `/polls/${idSlug(vote.id, vote.title)}`, at: vote.deadline, timed: true })),
    ...events.map(event => ({ kind: 'upcomingEvent', title: event.title, href: event.href, at: event.start, timed: !event.allDay })),
    story && { kind: 'localNews', title: story.title, href: `/news/${idSlug(story.id, story.title)}`, at: story.createdAt },
  ].filter(Boolean);

  return (
    <section aria-labelledby="municipal-highlights-title" className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="municipal-highlights-title" className="text-xl font-semibold text-slate-950">{t('highlights')}</h2>
        <Link href={`${base}?tab=events#location-content`} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">{t('calendar')}</Link>
      </div>
      {rows.length > 0 && (
        <ul className="divide-y divide-slate-200">
          {rows.map(row => (
            <li key={row.kind + row.href + row.at} className="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
              <span className="text-sm font-medium text-slate-600">{t(row.kind)}</span>
              <Link href={row.href} className="min-w-0 break-words font-semibold text-slate-950 hover:text-blue-700 hover:underline">{row.title}</Link>
              {row.at && <time dateTime={row.at} className="text-sm text-slate-600">{(row.timed ? formatDateTime : formatDate)(row.at, locale)}</time>}
            </li>
          ))}
        </ul>
      )}
      {!rows.length && (
        <p role="status" className="text-sm text-slate-600">
          {t(loading ? 'loadingHighlights' : agenda.error ? 'highlightsUnavailable' : 'emptyHighlights')}
        </p>
      )}
      {agenda.error && (
        <div className="mt-2 text-sm text-slate-600">
          <p role="status">{t('calendarError')}</p>
          <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-blue-700 hover:underline">{t('retry')}</button>
        </div>
      )}
    </section>
  );
}
