import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CalendarDaysIcon, MegaphoneIcon, NewspaperIcon, ChatBubbleLeftRightIcon, HandRaisedIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import ProposalUpdate from './ProposalUpdate';
import { activityScopeLabel, locationArticleLabel } from '@/lib/utils/locationActivity';
import { idSlug } from '@/lib/utils/slugify';

export default function LocationActionSummary({ location, polls = [], suggestions = [], news = [], articles = [],
  notices = [], events = [], loading, pending, unavailable, embedded = false }) {
  const t = useTranslations('placePage');
  const locale = useLocale();
  const [limit, setLimit] = useState(6);
  const recent = (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);
  // A deadline can arrive through the calendar as well as the linked polls.
  const byPollId = new Map(polls.map(poll => [String(poll.id), poll]));
  for (const entry of events) {
    if (entry.source === 'poll-deadline' && !byPollId.has(String(entry.sourceId))) {
      byPollId.set(String(entry.sourceId), { ...entry, id: entry.sourceId, deadline: entry.start, status: 'active' });
    }
  }
  const votes = [...byPollId.values()].filter(p => ['active', 'open'].includes(p.status)
    && (!p.deadline || Date.parse(p.deadline) > Date.now())).map(p => ({
    ...p, kind: t('vote'), href: '/polls/' + idSlug(p.id, p.title), icon: HandRaisedIcon, at: p.deadline || p.createdAt,
  })).sort((a, b) => (Date.parse(a.deadline) || Infinity) - (Date.parse(b.deadline) || Infinity) || recent(a, b));
  const editorial = articles.map(p => ({ ...p, kind: locationArticleLabel(p.type), href: '/articles/' + idSlug(p.id, p.title), icon: NewspaperIcon, at: p.createdAt })).sort(recent);
  const stories = news.map(p => ({ ...p, kind: t('story'), href: '/news/' + idSlug(p.id, p.title), icon: NewspaperIcon, at: p.createdAt })).sort(recent);
  const proposals = suggestions.map(p => ({
    ...p, kind: p.type === 'problem' ? t('problem') : t('proposal'), href: '/suggestions/' + p.id,
    proposal: true, icon: ChatBubbleLeftRightIcon, at: p.progress?.history?.at(-1)?.at || p.createdAt,
  })).sort(recent);
  const agenda = events.filter(event => event.source !== 'poll-deadline' && event.href).slice(0, 3).map(event => ({
    ...event, title: event.titles?.[locale] || event.title, kind: t('event'), icon: CalendarDaysIcon, at: event.start,
  }));
  const announcements = notices.map((notice, index) => ({
    ...notice, kind: t('notice'), icon: MegaphoneIcon, href: '#location-announcements', at: notice.startsAt, key: 'notice-' + index,
  }));
  // Feature each category, keeping upcoming dates in calendar order.
  const updates = [stories, editorial, proposals];
  const items = [
    ...[announcements, votes, agenda, ...updates].flatMap(group => group.slice(0, 1)),
    ...updates.flatMap(group => group.slice(1)).sort(recent),
    ...announcements.slice(1), ...votes.slice(1), ...agenda.slice(1),
  ];
  return (
    <section id={embedded ? undefined : 'location-overview'} aria-label={t('updates')}>
      {loading || (!items.length && pending) ? <p role="status" className="py-5 text-gray-600">{t('loading')}</p>
        : items.length ? <>
          <div className="divide-y divide-brand-border">
            {items.slice(0, limit).map(item => {
              const Icon = item.icon;
              const scope = activityScopeLabel(item.location);
              return <article key={item.key || item.id + ':' + item.href} className="flex items-start gap-3 py-4">
                <span className="rounded-xl bg-ivory p-2 text-copper"><Icon aria-hidden="true" className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-600">
                    {[item.kind, scope && item.location?.id !== location?.id ? scope : null].filter(Boolean).join(' · ')}
                    {Number.isFinite(Date.parse(item.at)) && <> · <time dateTime={item.at}>{item.deadline && t('until') + ' '}{new Date(item.at).toLocaleDateString(locale, {
                      day: 'numeric', month: 'short', timeZone: item.allDay ? 'UTC' : item.timezone,
                      ...(item.start && !item.allDay ? { hour: '2-digit', minute: '2-digit' } : {}),
                    })}</time></>}
                  </p>
                  <h3 className="mt-1 break-words font-semibold text-charcoal">{item.href.startsWith('#')
                    ? <a className="hover:text-copper hover:underline" href={item.href}>{item.title}</a>
                    : <Link className="hover:text-copper hover:underline" href={item.href}>{item.title}</Link>}</h3>
                  {item.proposal && <ProposalUpdate proposal={item} />}
                </div>
              </article>;
            })}
          </div>
          {items.length > limit && <button className="mr-5 min-h-11 text-sm font-semibold text-copper" onClick={() => setLimit(limit + 6)}>{t('more')}</button>}
        </> : !unavailable && <p className="py-4 text-gray-600">{t('empty')}</p>}
    </section>
  );
}
