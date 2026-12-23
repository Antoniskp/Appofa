'use client';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';


import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import TagInput from '@/components/ui/TagInput';
import { personAPI } from '@/lib/api/persons';
import { organizationAPI } from '@/lib/api/organizations';
import { newsProfileName } from '@/lib/utils/newsProfiles';

function mention(field, profile) {
  const person = field === 'linkedPeople';
  const color = person ? 'bg-blue-100 text-blue-800'
    : profile.type === 'party' ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800';
  return { field, profile, key: `${field}-${profile.id}`, name: newsProfileName(profile), color };
}

export default function VideoTagInput({ profiles, onProfilesChange, ...tagProps }) {
  const t = useTranslations('videos');
  const links = useTranslations('articles.newsLinks');
  const organizations = useTranslations('organizations');
  const [search, setSearch] = useState('');
  const [result, setResult] = useState(null);

  const countryCode = useDirectoryCountry();
  useEffect(() => {
    if (search.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      const params = { countryCode, search, limit: 8 };
      const [people, groups] = await Promise.allSettled([
        personAPI.search(params),
        organizationAPI.getAll({ ...params, publicOnly: true }),
      ]);
      if (!active) return;
      const users = people.value?.data?.users || [];
      const organizations = groups.value?.organizations || [];
      const matches = [
        ...users.map(profile => mention('linkedPeople', profile)),
        ...organizations.map(profile => mention('linkedOrganizations', profile)),
      ].filter(item => item.profile.slug);
      setResult({ countryCode, search, matches, error: people.status === 'rejected' || groups.status === 'rejected' });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, countryCode]);

  const selected = [
    ...profiles.linkedPeople.map(profile => mention('linkedPeople', profile)),
    ...profiles.linkedOrganizations.map(profile => mention('linkedOrganizations', profile)),
  ];
  const current = result?.countryCode === countryCode && result.search === search ? result : null;
  const options = current?.matches.filter(item => !selected.some(other => other.key === item.key)) || [];
  const status = search.length < 2 ? t('mention_hint')
    : !current ? links('searching')
    : current.error ? links('searchError')
    : !options.length ? links('noMatches') : null;

  return (
    <TagInput
      {...tagProps}
      label={t('tags_mentions')}
      placeholder={t('tags_mentions_placeholder')}
      helpText={t('tags_mentions_help')}
      mentions={{
        selected, options, status,
        onQuery: (query) => {
          if (query !== search) setResult(null);
          setSearch(query);
        },
        tagLabel: t('add_tag'),
        profileLabel: t('add_mention'),
        removeLabel: name => links('remove', { name }),
        onAdd: ({ field, profile }) => onProfilesChange({ [field]: [...profiles[field], profile] }),
        onRemove: ({ field, profile }) => onProfilesChange({
          [field]: profiles[field].filter(item => item.id !== profile.id),
        }),
        renderOption: ({ field, profile, name, color }) => {
          const image = profile.photo || profile.avatar || profile.logo;
          const person = field === 'linkedPeople';
          return (
            <span className="flex items-center gap-2">
              {image && <Image src={image} alt="" width={28} height={28} unoptimized className="size-7 rounded-full object-cover" />}
              <span className="min-w-0 flex-1 break-words">
                {name}
                {person && <span className="block text-xs text-gray-500">{profile.slug}</span>}
              </span>
              <span className={`rounded-full px-2 py-1 text-xs ${color}`}>
                {person ? t('person_label') : organizations(`type_${profile.type}`)}
              </span>
            </span>
          );
        },
      }}
    />
  );
}
