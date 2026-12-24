'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import Person from '@/components/competitions/Person';
import { useRound } from '@/components/competitions/useRound';

export default function PersonOfDay() {
  const { user, loading } = useAuth();
  // Discard the previous viewer's pick before fetching for a new session.
  return loading ? null : <DailyPick key={user?.id ?? 'guest'} />;
}

function DailyPick() {
  const t = useTranslations('competitions');
  const { data, error } = useRound('day/pick');
  if (error || !data) return null;
  return (
    <aside className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-slate-950 px-6 py-5 text-white">
        <div>
          <h2 className="text-xl font-bold text-amber-300">{t('day')}</h2>
          <p className="text-sm text-slate-300">{data.pick ? t('pick') : t('public')}</p>
        </div>
        {data.pick && <Person large person={data.pick} />}
        <Link href="/competitions" className="rounded-full bg-amber-300 px-5 py-3 font-semibold text-slate-950 hover:bg-amber-200">{t('open')} →</Link>
      </div>
    </aside>
  );
}
