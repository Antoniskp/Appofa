'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowUpIcon, ArrowsRightLeftIcon, ArrowDownIcon, ChevronDownIcon, MapIcon } from '@heroicons/react/24/outline';

const displayName = place => place.name_local || place.name;
const href = place => `/locations/${place.slug || place.id}`;
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ς', 'σ');
const control = 'inline-flex min-h-11 min-w-0 max-w-full flex-auto items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600 sm:flex-initial';

export function splitLocationChildren(children) {
  const areas = children.filter(place => place.type !== 'electoral_district');
  const districts = children.filter(place => place.type === 'electoral_district');
  // Electoral boundaries overlap administrative areas. Only map them when they are the sole layer.
  return { areas, districts, mapChildren: areas.length ? areas : districts };
}

function groupLabel(places, group, t) {
  if (group === 'districts') return t('inside.electoral_district');
  const type = places[0].type;
  const specific = ['country', 'prefecture', 'electoral_district', 'municipality'].includes(type)
    && places.every(place => place.type === type);
  return t(`${group}.${specific ? type : 'other'}`);
}

export default function LocationNavigation({ parent, siblings, areas, districts = [], hasMap, onOpenMap }) {
  const t = useTranslations('municipality.geography');
  const panelId = useId();
  const trigger = useRef(null);
  const [open, setOpen] = useState(null);
  const [query, setQuery] = useState('');

  const groups = [
    { key: 'siblings', places: siblings, Icon: ArrowsRightLeftIcon },
    { key: 'inside', places: areas, Icon: ArrowDownIcon },
    { key: 'districts', places: districts, Icon: ArrowDownIcon },
  ].filter(group => group.places.length);
  if (!parent && !groups.length && !hasMap) return null;
  const active = groups.find(group => group.key === open);
  const term = normalize(query.trim());
  const matches = active?.places.filter(place => normalize([place.name_local, place.name].join(' ')).includes(term));

  return (
    <nav aria-label={t('title')} className="mt-4 border-t border-blue-100 pt-4"
      onKeyDown={event => {
        if (event.key === 'Escape' && active) {
          setOpen(null);
          trigger.current?.focus();
        }
      }}>
      <div className="flex flex-wrap gap-2">
        {parent && <Link href={href(parent)} className={control} aria-label={t('up', { name: displayName(parent) })}>
          <ArrowUpIcon className="size-4 shrink-0" />
          <span className="break-words [overflow-wrap:anywhere]">{displayName(parent)}</span>
        </Link>}
        {groups.map(({ key, places, Icon }) => (
          <button key={key} type="button" className={control + ' aria-expanded:border-blue-600 aria-expanded:bg-blue-100'}
            aria-expanded={open === key} aria-controls={open === key ? panelId : undefined}
            onClick={event => {
              trigger.current = event.currentTarget;
              setQuery('');
              setOpen(open === key ? null : key);
            }}>
            <Icon className="size-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{groupLabel(places, key, t)} ({places.length})</span>
            <ChevronDownIcon className={open === key ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
          </button>
        ))}
        {hasMap && <button type="button" className={control} onClick={onOpenMap}>
          <MapIcon className="size-4 shrink-0" />{t('map')}
        </button>}
      </div>
      {active && <div key={open} id={panelId} className="mt-2 rounded-xl border border-blue-100 bg-white p-2">
        <input type="search" aria-label={t('search')} placeholder={t('search')} value={query}
          onChange={event => setQuery(event.target.value)}
          className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:ring-2 focus:ring-blue-600" />
        <ul className="mt-1 grid max-h-[35dvh] overflow-y-auto overscroll-contain sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(place => <li key={place.id} className="min-w-0">
            <Link href={href(place)} prefetch={false}
              className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium text-blue-800 [overflow-wrap:anywhere] hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-inset">
              {displayName(place)}
            </Link>
          </li>)}
        </ul>
        {!matches.length && <p role="status" className="p-3 text-sm text-slate-600">{t('empty')}</p>}
      </div>}
    </nav>
  );
}
