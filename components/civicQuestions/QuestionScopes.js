'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { BuildingLibraryIcon, ChevronDownIcon, GlobeAltIcon, MapPinIcon, Squares2X2Icon } from '@heroicons/react/24/outline';

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

export default function QuestionScopes({ location, parliament = false, countryCode, scopes, filters }) {
  const t = useTranslations('civicQuestions.list');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const trigger = useRef(null);
  const name = area => (locale === 'el' && area.name_local) || area.name;
  const ithaca = location?.slug === 'ithaca';
  const showIthaca = countryCode === 'GR' || countryCode === 'ALL';
  const other = location && !ithaca;
  const areas = (scopes?.locations || [])
    .filter(area => normalize([area.name, area.name_local, area.slug].join(' ')).includes(normalize(search.trim())))
    .sort((a, b) => name(a).localeCompare(name(b), locale));

  function href(destination) {
    const toParliament = destination.scope === 'parliament';
    const params = new URLSearchParams(toParliament ? {} : destination);
    if (filters.status !== (toParliament ? '' : 'open')) params.set('status', filters.status || 'all');
    if (filters.sortBy !== 'newest') params.set('sortBy', filters.sortBy);
    for (const key of ['category', 'search', 'decision', 'closingSoon']) {
      if (filters[key]) params.set(key, filters[key]);
    }
    return (toParliament ? '/citizens-parliament' : '/civic-questions') + (params.size ? '?' + params : '');
  }

  const style = selected => 'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-center text-sm font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ' +
    (selected ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white' : 'border-gray-300 bg-white text-gray-800 hover:border-blue-400 hover:bg-blue-50');
  const badge = count => count != null && <span className="rounded-full bg-current/10 px-1.5 py-0.5 text-xs tabular-nums">{count}</span>;

  return (
    <nav aria-label={t('scopeLabel')} className={'relative my-1.5 grid gap-1.5 sm:my-3 sm:gap-2 ' + (showIthaca ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-3')}>
      {[
        ['allAreas', Squares2X2Icon, !location && !parliament, {}, scopes?.all],
        ['parliament', BuildingLibraryIcon, parliament, { scope: 'parliament' }, scopes?.parliament],
        ['ithaca', MapPinIcon, ithaca, { scope: 'ithaca' }, scopes?.ithaca],
      ].filter(([label]) => label !== 'ithaca' || showIthaca).map(([label, Icon, selected, destination, count]) => (
        <Link key={label} href={href(destination)} scroll={false} aria-current={selected ? 'page' : undefined} className={style(selected)}>
          <Icon aria-hidden="true" className="hidden size-5 shrink-0 sm:block" />
          <span className="min-w-0 wrap-anywhere">{t(label)}</span>{badge(count)}
        </Link>
      ))}
      <div className="flex min-w-0" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          setOpen(false);
          trigger.current.focus();
        }
      }}>
        <button ref={trigger} type="button" className={style(other) + ' w-full'} aria-expanded={open}
          aria-controls={open ? 'question-areas' : undefined} onClick={() => { setOpen(!open); setSearch(''); }}>
          <GlobeAltIcon aria-hidden="true" className="hidden size-5 shrink-0 sm:block" />
          <span className="min-w-0 wrap-anywhere">{other ? name(location) : t('otherAreas')}</span>
          {badge(other ? scopes?.locations.find(area => area.id === location.id)?.count : scopes?.other)}
          <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
        </button>
        {open && (
          <div id="question-areas" className="absolute top-full right-0 z-20 mt-2 w-full max-w-sm rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
            <input autoFocus type="search" aria-label={t('searchAreas')} placeholder={t('searchAreas')} value={search}
              onChange={event => setSearch(event.target.value)} className="min-h-11 w-full rounded-lg border border-gray-300 px-3 text-gray-900" />
            <div className="mt-2 max-h-60 overflow-y-auto">
              {areas.map(area => (
                <Link key={area.id} href={href({ locationId: area.id })} scroll={false} onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm text-gray-800 hover:bg-blue-50">
                  {name(area)}{badge(area.count)}
                </Link>
              ))}
              {!areas.length && <p role="status" className="p-3 text-sm text-gray-600">{t('noAreas')}</p>}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
