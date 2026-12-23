'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useAsyncData } from '@/hooks/useAsyncData';
import { locationAPI } from '@/lib/api/locations';
import { suggestionAPI } from '@/lib/api/suggestions';
import { normalizeGreek } from '@/lib/normalizeGreek';

async function loadPlaces(type) {
  const places = [];
  while (true) {
    const { locations, pagination } = await locationAPI.getAll({ type, view: 'picker', limit: 500, offset: places.length });
    places.push(...locations);
    if (!locations.length || !pagination || places.length >= pagination.total) return places;
  }
}

export function MunicipalitySearch({ labels }) {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const { data, error, loading, refetch } = useAsyncData(async () => {
    if (!active) return [];
    return (await Promise.all([loadPlaces('municipality'), loadPlaces('prefecture')])).flat();
  }, [active]);
  const term = normalizeGreek(query.trim());
  const matches = term && data ? data.filter(place =>
    [place.name_local, place.name, place.slug].some(name => name && normalizeGreek(name).includes(term))
  ).slice(0, 6) : [];

  return (
    <div className="mt-4 max-w-xl">
      <label className="relative block">
        <span className="sr-only">{labels.title}</span>
        <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 size-5" />
        <input type="search" value={query} placeholder={labels.placeholder}
          onFocus={() => setActive(true)} onChange={event => { setActive(true); setQuery(event.target.value); }}
          className="min-h-12 w-full min-w-0 rounded-xl border border-blue-300 bg-white pl-10 pr-2 text-base" />
      </label>
      <div role="status" className="my-2 text-sm empty:hidden">
        {term && (loading ? labels.loading : error ? labels.error : matches.length ? labels.results : labels.empty)}
      </div>
      {term && error && <button type="button" className="min-h-11 underline" onClick={() => refetch()}>{labels.retry}</button>}
      {matches.length > 0 && (
        <ul className="divide-y divide-brand-border rounded-xl bg-white px-3">
          {matches.map(place => (
            <li key={place.id}>
              <Link prefetch={false} href={`/locations/${place.slug || place.id}`} className="flex min-h-12 items-center justify-between gap-2 py-2 hover:underline">
                <span className="min-w-0 break-words">
                  {(locale === 'el' && place.name_local) || place.name}
                  <small className="block text-slate-600">{labels[place.type]}{place.parent?.name && ` · ${place.parent.name}`}</small>
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/locations" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">{labels.all} →</Link>
    </div>
  );
}

export function RecentUpdates({ title, more }) {
  const { data } = useAsyncData(() => suggestionAPI.getProgress());
  const updates = data?.data?.filter(item => item.location && item.progress?.note).slice(0, 3);
  if (!updates?.length) return null;
  return (
    <section className="mt-10">
      <h2 className="text-2xl font-semibold sm:text-3xl">{title}</h2>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {updates.map(item => (
          <li key={item.id} className="min-w-0">
            <Link href={`/suggestions/${item.id}#proposal-progress`} className="surface-card surface-card-interactive block h-full break-words p-5">
              <p className="text-sm font-semibold text-blue-700">{item.location.name}</p>
              <h3 className="my-2 font-semibold">{item.title} →</h3>
              <p className="line-clamp-3 text-sm leading-6">{item.progress.note}</p>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/progress" className="inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline">{more} →</Link>
    </section>
  );
}
