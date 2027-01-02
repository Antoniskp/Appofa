'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { selectDirectoryCountry, useDirectoryCountry } from '@/hooks/useDirectoryCountry';

const flags = { GR: '🇬🇷', CY: '🇨🇾', RO: '🇷🇴', ALL: '🌍' };

export default function CountrySwitcher() {
  const t = useTranslations('nav');
  const country = useDirectoryCountry();
  const router = useRouter();

  function change(event) {
    selectDirectoryCountry(event.target.value);
    const url = new URL(window.location.href);
    if (['/search', '/users', '/civic-questions'].includes(url.pathname)) {
      for (const key of ['page', 'area', 'location', 'locationId', 'party', 'org']) url.searchParams.delete(key);
      if (url.pathname === '/civic-questions' && url.searchParams.get('scope') === 'ithaca') url.searchParams.delete('scope');
      window.history.replaceState(null, '', url);
    }
    // Refresh server-rendered parties and invalidate prefetched routes.
    router.refresh();
  }

  return (
    <label className="relative ml-auto inline-flex h-11 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium text-blue-900 hover:bg-seafoam/40 focus-within:ring-2 focus-within:ring-blue-600">
      <span aria-hidden="true">{flags[country]}</span>
      <span aria-hidden="true" className="hidden sm:inline">{t('countries.' + country)}</span>
      <span aria-hidden="true">▾</span>
      <select aria-label={t('change_country')} value={country} onChange={change}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
        {Object.entries(flags).map(([code, flag]) => (
          <option key={code} value={code}>{flag} {t('countries.' + code)}</option>
        ))}
      </select>
    </label>
  );
}
