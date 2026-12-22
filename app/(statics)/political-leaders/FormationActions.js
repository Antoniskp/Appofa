'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';

const formations = '/dream-team/gr?tab=formations';

export default function FormationActions() {
  const { user } = useAuth();
  const t = useTranslations('politicalLeaders');

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
      <Link href={user ? formations : buildAuthPath('/register', formations)}
        className="inline-flex min-h-12 items-center gap-3 rounded-xl bg-copper px-5 py-3 font-semibold text-white hover:bg-blue-600">
        {t(user ? 'create' : 'join')}
        <ArrowRightIcon aria-hidden="true" className="h-5 w-5 shrink-0" />
      </Link>
      {!user && (
        <Link href={buildAuthPath('/login', formations)}
          className="inline-flex min-h-11 items-center font-semibold text-blue-700 underline underline-offset-4">
          {t('login')}
        </Link>
      )}
    </div>
  );
}
