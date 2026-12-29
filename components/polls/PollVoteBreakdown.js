import { useFormatter, useTranslations } from 'next-intl';
import { getPollOptionColor } from '@/lib/poll-chart-colors';
import UserAvatar from '@/components/user/UserAvatar';
import PollOptionLogo from './PollOptionLogo';

export function PublicVoters({ voters = [] }) {
  if (!voters.length) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold text-gray-500">Public voters</span>
      {voters.slice(0, 10).map((voter) => (
        <span key={voter.id} className="inline-flex items-center gap-1 rounded-full bg-gray-50 px-2 py-1 text-xs text-gray-700">
          <UserAvatar user={voter} size="h-5 w-5" textSize="text-[10px]" showBadges={false} />
          {voter.username}
        </span>
      ))}
      {voters.length > 10 && <span className="text-xs text-gray-500">+{voters.length - 10}</span>}
    </div>
  );
}

export function PollVoteGroupTotals({ groups, className = '' }) {
  const t = useTranslations('polls');

  if (!groups) return null;

  return (
    <dl className={`grid grid-cols-2 gap-3 ${className}`}>
      {groups.map(({ key, totalVotes }) => (
        <div key={key} className={key === 'local' ? 'col-span-full' : undefined}>
          <dt className="font-medium">{t(`vote_breakdown.${key === 'local' ? 'local_subset' : key}`)}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{t('vote_breakdown.count', { count: totalVotes })}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PollVoteBreakdown({ poll, groups, showPublicVoters = false, rankOptions = false }) {
  const t = useTranslations('polls');
  const format = useFormatter();

  if (!groups) return <p className="text-sm text-gray-600">{t('vote_breakdown.unavailable')}</p>;

  const rankByVotes = rankOptions && poll.type !== 'binary';
  const showSideBySide = !rankByVotes || groups.filter(group => group.key !== 'local').every(group => group.totalVotes > 0);

  return (
    <div className={`grid items-start gap-4 ${showSideBySide ? 'sm:grid-cols-2' : ''}`}>
      {groups.map(({ key, options, totalVotes }) => {
        const rows = options.map((option, index) => ({ option, index }));
        if (rankByVotes) rows.sort((a, b) => b.option.voteCount - a.option.voteCount);

        return (
          <section key={key} aria-label={t(`vote_breakdown.${key}`)} className={`min-w-0 overflow-hidden rounded-xl border border-brand-border ${key === 'local' ? 'col-span-full' : ''}`}>
            <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3 ${key === 'account' ? 'bg-blue-50 text-blue-950' : 'bg-gray-50 text-gray-900'}`}>
              <h3 className="text-base font-semibold">{t(`vote_breakdown.${key}`)}</h3>
              <span className="text-sm tabular-nums">{t('vote_breakdown.count', { count: totalVotes })}</span>
            </div>
            {key === 'local' && (
              <p className="border-t border-gray-200 px-4 py-2 text-sm text-gray-600">
                {poll.location?.name && <strong>{poll.location.name} · </strong>}
                {t('vote_breakdown.local_note')}
              </p>
            )}
            {totalVotes === 0 ? (
              <p className="border-t border-gray-200 px-4 py-4 text-sm text-gray-600">{t(`vote_breakdown.${key}_empty`)}</p>
            ) : (
              <ul className="divide-y divide-gray-200 border-t border-gray-200">
                {rows.map(({ option, index }) => {
                  const share = option.voteCount / totalVotes;
                  const color = poll.type === 'binary' && !poll.useCustomColors
                    ? (index === 0 ? '#15803d' : '#dc2626')
                    : getPollOptionColor(poll, option, index);
                  return (
                    <li key={option.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-3 text-sm">
                        <div className="flex min-w-0 items-center gap-2 font-medium text-gray-900">
                          <PollOptionLogo poll={poll} option={option} />
                          <span className="break-words [overflow-wrap:anywhere]">{option.text || option.displayText || t('numbered_option', { number: index + 1 })}</span>
                        </div>
                        <span className="shrink-0 text-right tabular-nums text-gray-600">
                          <strong className="text-gray-900">{format.number(share, { style: 'percent', maximumFractionDigits: 1 })}</strong>
                          {' · '}{t('vote_breakdown.count', { count: option.voteCount })}
                        </span>
                      </div>
                      <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: color }} />
                      </div>
                      {showPublicVoters && <PublicVoters voters={option.publicVoters} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
