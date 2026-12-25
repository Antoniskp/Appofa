import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ClockIcon, StarIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import Person from './Person';

export const panel = 'rounded-2xl border border-stone-200 bg-white p-5 sm:p-6';

function Countdown({ closesAt, refresh }) {
  const t = useTranslations('competitions');
  const [now, setNow] = useState(Date.now);
  const minutes = Math.ceil((closesAt - now) / 60000);
  useEffect(() => {
    if (!closesAt) return;
    if (minutes <= 0) {
      refresh();
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), Math.max(100, closesAt - Date.now() - (minutes - 1) * 60000));
    return () => clearTimeout(timer);
  }, [minutes, closesAt, refresh, now]);
  if (!closesAt || minutes <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" title={new Date(closesAt).toLocaleString(undefined, { timeZone: 'Europe/Athens' }) + ' (Europe/Athens)'}>
      <ClockIcon className="size-5" aria-hidden="true" />
      {t('remaining', { days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 })}
    </span>
  );
}

export function Summary({ data, category, refresh }) {
  const t = useTranslations('competitions');
  const locale = useLocale();
  const date = new Date(data.round).toLocaleDateString(locale, {
    timeZone: 'UTC', year: 'numeric', month: category !== 'year' ? 'long' : undefined,
    day: category === 'day' ? 'numeric' : undefined,
  });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-stone-300 py-4 text-sm">
      <span className="inline-flex items-center gap-2 font-semibold"><span className="size-2 rounded-full bg-emerald-600" />{t('active')} · {date}</span>
      <span>{t('votes', { count: data.totalVotes })} · {t('candidates', { count: data.totalCandidates })}</span>
      <Countdown closesAt={data.closesAt} refresh={refresh} />
    </div>
  );
}

export function Highlights({ data, voteButton }) {
  const t = useTranslations('competitions');
  const [first, second] = data.leaders;
  const tied = second && first.votes === second.votes;
  if (!data.pick && !first) return null;
  return (
    <div className={'grid gap-4 ' + (data.pick && first ? 'md:grid-cols-2' : '')}>
      {data.pick && (
        <article className="space-y-5 rounded-2xl bg-stone-900 p-6 text-white">
          <h2 className="flex items-center gap-2 font-bold text-amber-300"><StarIcon className="size-5" />{t('pick')}</h2>
          <Person large person={data.pick} />
        </article>
      )}
      {first && (
        <article className="space-y-5 rounded-2xl border border-amber-300 bg-amber-50 p-6">
          <h2 className="flex items-center gap-2 font-bold text-amber-900"><UserGroupIcon className="size-5" />{t('leading')}</h2>
          {tied ? <p className="font-serif text-xl font-bold">{t('tie')} · {t('votes', { count: first.votes })}</p> :
            <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-between">
              <Person large person={first.person} />
              <div className="flex flex-wrap items-center gap-3 text-sm font-bold">{t('votes', { count: first.votes })}{voteButton(first.person)}</div>
            </div>}
        </article>
      )}
    </div>
  );
}

const medals = ['bg-amber-200 text-amber-950', 'bg-slate-200 text-slate-800', 'bg-orange-200 text-orange-950'];

export function Leaderboard({ data, voteButton }) {
  const t = useTranslations('competitions');
  const locale = useLocale();
  const { leaders, totalVotes } = data;
  // Keep the last snapshot for this viewer and round only. Ties share rank.
  const [snapshot, setSnapshot] = useState({ leaders, previous: [] });
  if (snapshot.leaders !== leaders) setSnapshot({ leaders, previous: snapshot.leaders });
  const rankOf = (list, votes) => list.findIndex(row => row.votes === votes) + 1;
  const showShare = totalVotes >= 5;
  return (
    <section className={panel}>
      <h2 className="mb-3 font-serif text-2xl font-bold">{t('public')}</h2>
      {!leaders.length && <p>{t('empty')}</p>}
      <ol className="divide-y divide-stone-200">
        {leaders.map(({ person, votes }) => {
          const rank = rankOf(leaders, votes);
          const old = snapshot.previous.find(entry => entry.person.id === person.id);
          const delta = old ? rankOf(snapshot.previous, old.votes) - rank : 0;
          const share = votes / totalVotes;
          return (
            <li key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
              <div className="text-center text-sm font-bold">
                <span className={'grid size-8 place-items-center rounded-full ' + (medals[rank - 1] || 'bg-stone-100')}>{rank}</span>
                {delta !== 0 && <span title={t('movement')} className={delta > 0 ? 'text-emerald-700' : 'text-red-700'}>{delta > 0 ? '↑' : '↓'}{Math.abs(delta)}</span>}
              </div>
              <Person person={person} />
              <div className="col-start-2 flex gap-2 text-sm tabular-nums sm:col-start-3 sm:block sm:text-right">
                <strong>{t('votes', { count: votes })}</strong>
                {showShare && <div>{share.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 })}</div>}
              </div>
              <div className="col-start-2 empty:hidden sm:col-start-4 sm:ml-4">{voteButton(person)}</div>
              {showShare && <div className="col-start-2 h-1.5 overflow-hidden rounded-full bg-stone-100 sm:col-span-2 sm:col-start-2" aria-hidden="true">
                <div className="h-full rounded-full bg-amber-500" style={{ width: share * 100 + '%' }} />
              </div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
