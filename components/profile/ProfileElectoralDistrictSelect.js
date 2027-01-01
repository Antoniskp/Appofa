'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { electoralDistrictOptions, getElectoralDistrictId, loadMappedElectoralDistrictIds } from '@/lib/electoral-districts';

export default function ProfileElectoralDistrictSelect({ homeLocationId, homeLocation, value, onChange, locked = false }) {
  const t = useTranslations('profile.electoral_district');
  const tMap = useTranslations('homeMap.electoral');
  const id = useId();
  const [lookup, setLookup] = useState(null);
  const directDistrictId = getElectoralDistrictId(homeLocation?.slug);
  const lookupLocationId = !value && !directDistrictId ? homeLocationId : null;

  useEffect(() => {
    if (!lookupLocationId) return;

    let cancelled = false;
    loadMappedElectoralDistrictIds(lookupLocationId).then(districtIds => {
      if (!cancelled) setLookup({ locationId: lookupLocationId, districtIds });
    }).catch(() => {
      if (!cancelled) setLookup({ locationId: lookupLocationId, error: true });
    });

    return () => { cancelled = true; };
  }, [lookupLocationId]);

  const currentLookup = lookup?.locationId === lookupLocationId ? lookup : null;
  const matches = currentLookup?.districtIds || [];
  const automaticDistrictId = directDistrictId || (matches.length === 1 ? matches[0] : null);
  const automaticDistrictName = automaticDistrictId === 'district-state'
    ? tMap('state')
    : electoralDistrictOptions.find(district => district.id === automaticDistrictId)?.name;

  let help = t('manual');
  if (!value) {
    if (automaticDistrictName) help = t('resolved', { district: automaticDistrictName });
    else if (!homeLocationId) help = t('no_home_location');
    else if (!currentLookup && lookupLocationId) help = t('loading');
    else if (currentLookup?.error) help = t('lookup_failed');
    else if (matches.length > 1) help = t('multiple_matches');
    else help = t('no_match');
  }

  if (locked) return (
    <div className="text-sm" role="status">
      <p className="font-medium">{t('label')}</p>
      <p>{help}</p>
    </div>
  );

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">{t('label')}</label>
      <select
        id={id}
        name="electoralDistrictSlug"
        value={value || ''}
        onChange={onChange}
        aria-describedby={`${id}-help`}
        className="w-full rounded-md border border-gray-300 bg-white px-4 py-2 text-gray-900 focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
      >
        <option value="">{t('automatic')}</option>
        {electoralDistrictOptions.map(district => (
          <option key={district.id} value={district.slug}>{district.name}</option>
        ))}
      </select>
      <p id={`${id}-help`} role="status" className="mt-1 text-xs text-gray-600">{help}</p>
    </div>
  );
}
