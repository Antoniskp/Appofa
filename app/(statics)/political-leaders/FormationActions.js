'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon, PlusIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';

const editor = '/dream-team/gr?tab=formations&new=1';
const roles = {
  prime: 'prothypoyrgos',
  health: 'ypoyrgos-ygeias',
  education: 'ypoyrgos-paideias',
  finance: 'ypoyrgos-ethnikis-oikonomias',
};

export default function FormationActions({ variant = 'create' }) {
  const { user } = useAuth();
  const t = useTranslations('politicalLeaders');
  const destination = path => user ? path : buildAuthPath('/register', path);

  if (variant === 'preview') {
    return (
      <>
        {Object.entries(roles).map(([role, slug]) => (
          <Link key={role} href={destination(`${editor}&role=${slug}`)}
            className="group flex min-h-12 items-center justify-between gap-2 border-t border-white/20 py-2 text-sm sm:text-base">
            {t(role)}
            <span className="inline-flex shrink-0 items-center gap-1 text-sand group-hover:underline">
              <PlusIcon aria-hidden="true" className="size-4 shrink-0" />
              <span className="max-[400px]:sr-only">{t('choose')}</span>
            </span>
          </Link>
        ))}
        <Link href={destination(editor)} className="flex min-h-12 items-center justify-between gap-2 border-t border-white/20 pt-2 font-semibold hover:underline">
          {t('complete')} <ArrowRightIcon aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      </>
    );
  }

  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-x-5 gap-y-1 sm:w-auto sm:justify-start">
      <Link href={destination(editor)}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-copper px-3 py-3 text-center font-semibold text-white hover:bg-blue-700 max-[400px]:text-sm sm:w-auto">
        {t(variant)} <ArrowRightIcon aria-hidden="true" className="size-5 shrink-0" />
      </Link>
      {!user && (
        <Link href={buildAuthPath('/login', editor)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          {t('login')}
        </Link>
      )}
    </div>
  );
}
