'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowUpRightIcon, ChartBarIcon, FlagIcon, StarIcon, UserGroupIcon } from '@heroicons/react/24/outline';

const icons = { poll: ChartBarIcon, dreamTeam: UserGroupIcon, party: FlagIcon };

export function VoteHighlightLabel({ entry }) {
  const t = useTranslations('profileVoteHighlights');
  const Icon = icons[entry.kind];

  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sand text-blue-700">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 break-words">
        <p className="text-xs font-medium text-blue-700">{t(`kind.${entry.kind}`)}</p>
        <p className="mt-0.5 text-sm font-semibold text-charcoal">{entry.choice || t('numberedOption', { number: entry.optionNumber })}</p>
        {entry.title && <p className="mt-0.5 text-sm text-gray-600">{entry.title}</p>}
      </div>
    </div>
  );
}

export default function ProfileVoteHighlights({ entries, isOwner }) {
  const t = useTranslations('profileVoteHighlights');
  if (!entries?.length) return null;

  return (
    <section aria-labelledby="public-vote-highlights" className="overflow-hidden rounded-2xl border border-brand-border bg-ivory shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-4 pt-5 sm:px-6">
        <div className="flex items-start gap-3">
          <StarIcon className="mt-0.5 h-5 w-5 shrink-0 text-copper" aria-hidden="true" />
          <div>
            <h2 id="public-vote-highlights" className="text-lg font-semibold text-charcoal">{t('title')}</h2>
            <p className="text-sm text-gray-600">{t('publicDescription')}</p>
          </div>
        </div>
        {isOwner && <Link href="/profile#vote-highlights" className="text-sm font-medium text-blue-700 hover:underline">{t('edit')}</Link>}
      </div>
      <ul className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-6 sm:pb-6">
        {entries.map((entry, index) => (
          <li key={`${entry.kind}-${index}`}>
            <Link
              href={entry.href}
              className="flex h-full items-start justify-between gap-2 rounded-xl border border-brand-border bg-white p-3.5 transition hover:border-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-copper"
            >
              <VoteHighlightLabel entry={entry} />
              <ArrowUpRightIcon className="mt-1 h-4 w-4 shrink-0 text-copper" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
