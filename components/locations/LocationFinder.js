'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { locationAPI } from '@/lib/api';
import { normalizeMapSearch } from '@/lib/map-utils';

const name = place => place?.name_local || place?.name;
const normalize = text => normalizeMapSearch(text).replace(/ς/g, 'σ');

// Only group confirmed aliases. Never conflate towns that happen to share a name.
const aliases = new Map([['greece-attica-official-dimos-athinaion', 'greece-attica-athens']]);

export function findPlaces(places, query, home) {
  const search = normalize(query);
  const bySlug = new Map(places.filter(place => place.slug).map(place => [place.slug, place]));
  const matches = new Map();
  for (const place of places) {
    if (place.type === 'electoral_district') continue;
    const target = bySlug.get(aliases.get(place.slug)) || place;
    const names = [place.name, place.name_local].filter(Boolean).map(normalize);
    if (!names.some(n => n.includes(search))) continue;
    const rank = home?.id === target.id || home?.id === place.id ? 0
      : names.includes(search) ? 1 : names.some(n => n.startsWith(search)) ? 2 : 3;
    if (!matches.has(target.id) || matches.get(target.id).rank > rank) matches.set(target.id, { target, rank });
  }
  return [...matches.values()].sort((a, b) => a.rank - b.rank || name(a.target).localeCompare(name(b.target), 'el')).map(row => row.target);
}

export default function LocationFinder({ location, childrenPlaces, home, siblings, mapAction }) {
  const t = useTranslations('placePage');
  const [open, setOpen] = useState(['country', 'prefecture'].includes(location.type));
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(12);
  const [directory, setDirectory] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const searching = Boolean(query.trim());
  useEffect(() => {
    if (!searching || directory) return;
    let active = true;
    async function load() {
      setError(false);
      const all = [];
      while (active) {
        const response = await locationAPI.getAll({ view: 'directory', limit: 500, offset: all.length });
        if (!response.success) throw new Error();
        all.push(...response.locations);
        if (!response.locations.length || all.length >= (response.pagination?.total ?? 0)) break;
      }
      if (active) setDirectory(all);
    }
    const timer = setTimeout(() => load().catch(() => { if (active) setError(true); }), 200);
    return () => { active = false; clearTimeout(timer); };
  }, [searching, directory, retry]);

  const places = findPlaces(searching ? directory || [] : childrenPlaces, query, home);
  const alternate = location.slug && siblings.find(place => place.slug &&
    (aliases.get(place.slug) === location.slug || aliases.get(location.slug) === place.slug));
  const link = place => (
    <Link key={place.id} prefetch={false} href={`/locations/${place.slug || place.id}`}
      className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-gray-100 px-2 py-2 text-sm font-medium text-copper hover:bg-ivory">
      {name(place)} {searching && <span className="text-gray-600">{name(place.parent)}</span>}
    </Link>
  );
  return <>
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <button type="button" className="flex min-h-11 items-center gap-2 text-sm font-semibold text-copper"
        aria-expanded={open} aria-controls="location-picker" onClick={() => setOpen(value => !value)}>
        <MagnifyingGlassIcon className="h-5 w-5" aria-hidden="true" />
        {location.type === 'municipality' ? t('change') : t('find')}
        <ChevronDownIcon className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {mapAction}
    </div>
    <div hidden={!open} id="location-picker" className="pb-3">
      <input type="search" aria-label={t('find')} value={query} onChange={event => { setQuery(event.target.value); setShown(12); }}
        placeholder={t('placeholder')} className="w-full rounded-xl border border-brand-border bg-white px-4 py-3 text-base" />
      {searching ? <div aria-live="polite">
        {error ? <button className="min-h-11 text-copper" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>
          : !directory ? <p className="py-2">{t('loading')}</p>
            : !places.length ? <p className="py-2">{t('noPlaces')}</p>
              : <div className="max-h-72 overflow-y-auto">
                {places.slice(0, shown).map(link)}
                {places.length > shown && <button className="min-h-11 px-2 font-semibold text-copper" onClick={() => setShown(shown + 12)}>{t('more')}</button>}
              </div>}
      </div> : <>
        {home && home.id !== location.id && <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-copper" href={`/locations/${home.slug || home.id}`}>{t('home')} · {name(home)}</Link>}
        {alternate && <div className="text-sm">{t('related')}{link(alternate)}</div>}
        {places.length > 0 && <details>
          <summary className="cursor-pointer py-3 text-sm font-medium">{t('browse')} ({places.length})</summary>
          <div className="max-h-72 overflow-y-auto">{places.map(link)}</div>
        </details>}
      </>}
    </div>
  </>;
}
