'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import Person from '@/components/competitions/Person';
import { useRound } from '@/components/competitions/useRound';

export default function PersonOfDay() {
  const { user, loading } = useAuth();
  // Clear member-only profiles when the viewer changes.
  return loading ? null : <Highlights key={user?.id ?? 'guest'} />;
}

function Highlights() {
  const t = useTranslations('competitions');
  const { data, error } = useRound('highlights');
  if (error || !data) return null;
  return (
    <aside className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
      <div className="rounded-2xl bg-slate-950 px-5 py-5 text-white sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-amber-300">{t('frontRunners')}</h2>
          <Link href="/competitions" className="rounded-full bg-amber-300 px-5 py-3 font-semibold text-slate-950 hover:bg-amber-200">{t('open')} →</Link>
        </div>
        <ul className="mt-4 grid gap-5 border-t border-white/15 pt-4 md:grid-cols-3">
          {['day', 'month', 'year'].map(category => {
            const leader = data.leaders[category];
            return (
              <li key={category} className="min-w-0 space-y-3">
                <h3 className="font-semibold text-amber-200">
                  <Link href={'/competitions?category=' + category} className="hover:underline">{t(category)} →</Link>
                </h3>
                {leader ? (
                  <Person person={leader.person}>
                    <span className="block text-sm font-normal text-slate-300">
                      {t('votes', { count: leader.votes })}{leader.tied && ' · ' + t('tie')}
                    </span>
                  </Person>
                ) : <p className="text-sm text-slate-300">{t('empty')}</p>}
              </li>
            );
          })}
        </ul>
        {data.pick && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/15 pt-4">
            <span className="text-sm text-amber-200">{t('pick')} · {t('day')}</span>
            <Person person={data.pick} />
          </div>
        )}
      </div>
    </aside>
  );
}
