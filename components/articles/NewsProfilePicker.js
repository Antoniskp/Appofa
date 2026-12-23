'use client';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';


import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { XMarkIcon } from '@heroicons/react/24/outline';
import Image from 'next/image';
import FormInput from '@/components/ui/FormInput';
import { organizationAPI } from '@/lib/api/organizations';
import { personAPI } from '@/lib/api/persons';
import { newsProfileName } from '@/lib/utils/newsProfiles';

export default function NewsProfilePicker({ kind, selected, onChange, disabled, single = false }) {
  const t = useTranslations('articles.newsLinks');
  const tOrganizations = useTranslations('organizations');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const search = query.trim();

  const countryCode = useDirectoryCountry();
  useEffect(() => {
    if (search.length < 2) return;

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const params = { countryCode, search, limit: 12 };
        const response = kind === 'people'
          ? await personAPI.search(params)
          : await organizationAPI.getAll({ ...params, publicOnly: true });
        const profiles = kind === 'people' ? response.data.users : response.organizations;
        if (active) setResult({ countryCode, search, profiles: profiles.filter((profile) => profile.slug) });
      } catch {
        if (active) setResult({ countryCode, search, error: true });
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, search, countryCode]);

  const currentResult = result?.countryCode === countryCode && result.search === search ? result : null;
  const choices = currentResult?.profiles?.filter((profile) => !selected.some(({ id }) => id === profile.id)) || [];
  const select = (profile) => {
    onChange(single ? [profile] : [...selected, profile]);
    setQuery('');
    setResult(null);
  };

  return (
    <div className="space-y-2">
      <FormInput
        name={`linked-news-${kind}`}
        label={t(kind)}
        value={query}
        placeholder={t(kind === 'people' ? 'searchPeople' : 'searchOrganizations')}
        onChange={(event) => {
          setQuery(event.target.value);
          if (event.target.value.trim() !== search) setResult(null);
        }}
        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
        autoComplete="off"
        disabled={disabled}
      />
      {search.length >= 2 && (
        <div>
          {choices.length > 0 ? (
            <ul className="max-h-48 divide-y overflow-auto rounded-md border border-gray-200">
              {choices.map((profile) => (
                <li key={profile.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => select(profile)}
                    className="flex w-full flex-wrap items-center justify-between gap-x-2 px-3 py-2 text-left text-sm hover:bg-blue-50 focus-visible:bg-blue-50"
                  >
                    <span className="flex items-center gap-2">
                      {(profile.logo || profile.photo || profile.avatar) && (
                        <Image src={profile.logo || profile.photo || profile.avatar} alt="" width={28} height={28}
                          unoptimized className="size-7 rounded-full object-cover" />
                      )}
                      {newsProfileName(profile)}
                    </span>
                    <span className="text-xs text-gray-500">
                      {kind === 'organizations' ? tOrganizations(`type_${profile.type}`) : profile.slug}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-sm text-gray-600">
              {t(currentResult?.error ? 'searchError' : currentResult ? 'noMatches' : 'searching')}
            </p>
          )}
        </div>
      )}
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {selected.map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(selected.filter(({ id }) => id !== profile.id))}
                aria-label={t('remove', { name: newsProfileName(profile) })}
                className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-sm text-blue-800 hover:bg-blue-100"
              >
                {newsProfileName(profile)}
                <XMarkIcon aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
