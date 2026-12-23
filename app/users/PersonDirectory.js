'use client';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';


import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  MagnifyingGlassIcon, MapIcon, Squares2X2Icon, TableCellsIcon, XMarkIcon,
} from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useAuth } from '@/lib/auth-context';
import { roleTitle, period } from '@/lib/personDirectory';
import Pagination from '@/components/ui/Pagination';
import UserAvatar from '@/components/user/UserAvatar';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import DirectoryFilters from './DirectoryFilters';

function ResearchTable({ profiles, showResidence }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-brand-border bg-white">
      <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
        <caption className="sr-only">Πρόσωπα και ιδιότητες που ταιριάζουν στα φίλτρα</caption>
        <thead className="border-b border-brand-border bg-ivory text-xs text-gray-600">
          <tr>
            <th scope="col" className="w-1/2 px-3 py-3 sm:w-[36%] sm:px-4 lg:w-[31%]">Πρόσωπο</th>
            <th scope="col" className="px-3 py-3">Ιδιότητα / Φορέας</th>
            <th scope="col" className="hidden w-[22%] px-3 py-3 sm:table-cell">Περιοχή αρμοδιότητας</th>
            <th scope="col" className="hidden w-[18%] px-3 py-3 lg:table-cell">Θητεία</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
          {profiles.map(person => {
            const role = person.first;
            return (
              <tr key={person.id} className="hover:bg-ivory/70">
                <th scope="row" className="p-0 font-semibold">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <UserAvatar user={{ ...person, username: person.name, avatar: person.photo }}
                      size="h-[4.75rem] w-[4.75rem] sm:h-20 sm:w-20" textSize="text-xl" square expandable showZoomIcon={false} />
                    <Link href={person.href} prefetch={false} className="min-w-0 py-1 hover:text-blue-600 hover:underline">
                      {person.name}
                      {person.username && <span className="block text-xs font-normal text-gray-500">@{person.username}</span>}
                      {showResidence && person.location && (
                        <span className="block text-xs font-normal text-gray-600">Κατοικία · {person.location}</span>
                      )}
                    </Link>
                  </div>
                </th>
                <td className="px-3 py-1">
                  <div className="font-medium text-blue-800">{role?.title || role?.label || '—'}</div>
                  <div className="text-xs text-gray-600">{[role?.organization, role?.subject, ...person.parties].filter(Boolean).join(' · ')}</div>
                  {person.expertise.length > 0 && <div className="text-xs text-gray-600">{person.expertise.join(' · ')}</div>}
                  {role?.area && <div className="text-xs sm:hidden">{role.area}</div>}
                  {role && <div className="text-xs text-gray-500 lg:hidden">{period(role)}</div>}
                </td>
                <td className="hidden px-3 py-3 sm:table-cell">{role?.area || '—'}</td>
                <td className="hidden px-3 py-3 text-xs tabular-nums text-gray-600 lg:table-cell">{role ? period(role) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Portrait({ person }) {
  return <UserAvatar user={{ ...person, username: person.name, avatar: person.photo }} size="h-14 w-14" textSize="text-lg" expandable />;
}

export default function PersonDirectory() {
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const t = useTranslations('users');
  const countryCode = useDirectoryCountry();
  const { data: stats } = useAsyncData(async () =>
    countryCode === 'ALL' ? (await authAPI.getPublicUserStats()).data : null, [countryCode]);
  const start = useRef(null);
  const table = params.get('view') !== 'cards';
  const directoryParams = new URLSearchParams(params);
  directoryParams.set('countryCode', countryCode);
  directoryParams.delete('limit');
  directoryParams.delete('view');
  directoryParams.delete('status');
  const query = directoryParams.toString();
  const search = params.get('search') || params.get('q') || '';
  const [text, setText] = useState(search);
  useEffect(() => { setText(search); }, [search]);

  const { data, loading, error, refetch } = useAsyncData(async () => {
    if (authLoading) return null;
    const response = await authAPI.getDirectory(directoryParams);
    return { ...response.data, countryCode, viewer: user?.id, requestedRoles: JSON.stringify(directoryParams.getAll('role')) };
  }, [query, authLoading, user?.id]);
  const ready = !authLoading && data?.countryCode === countryCode && data?.viewer === user?.id;
  const directory = ready ? data : null;
  const { profiles = [], total = 0, page = 1, totalPages = 0 } = directory || {};

  const change = useCallback((key, value) => {
    const next = new URLSearchParams(window.location.search);
    if (key !== 'view') next.delete('page');
    next.delete('compare');
    next.delete('status');
    if (directory?.requestedRoles === JSON.stringify(next.getAll('role')) && directory.selectedRoles) {
      next.delete('role');
      for (const role of directory.selectedRoles) next.append('role', role);
    }
    if (key === 'search') next.delete('q');
    if (key === 'clear') {
      for (const id of [...next.keys()]) if (id !== 'view') next.delete(id);
      setText('');
    } else {
      next.delete(key);
      for (const item of [].concat(value)) if (item) next.append(key, item);
    }
    const href = next.size ? '/users?' + next : '/users';
    if (key === 'search') window.history.replaceState(null, '', href);
    else window.history.pushState(null, '', href);
    if (key === 'page') start.current?.scrollIntoView({ block: 'start' });
  }, [directory]);

  useEffect(() => {
    if (text === search) return;
    const timer = setTimeout(() => change('search', text), 250);
    return () => clearTimeout(timer);
  }, [text, search, change]);

  return (
    <div className="text-slate-900">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('title')}</h1>
            {countryCode === 'ALL' && Number.isInteger(stats?.registeredUsers) && (
              <span className="text-sm text-slate-500">{stats.registeredUsers} {t('stats_community_members')}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">{t('subtitle')}</p>
        </div>
        <details className="text-sm font-medium text-blue-700">
          <summary className="cursor-pointer hover:underline">Σχετικές σελίδες</summary>
          <nav aria-label="Σχετικές σελίδες" className="mt-2 flex flex-wrap items-center gap-4">
            <Link className="inline-flex items-center gap-1.5 hover:underline" href="/parliamentarians"><MapIcon className="h-5 w-5" />Εκλογικός χάρτης</Link>
            <Link className="hover:underline" href="/candidates">Υποψήφιοι</Link>
            <Link className="hover:underline" href="/creators">Δημιουργοί</Link>
            <Link className="hover:underline" href="/worthy-citizens">{t('worthy_citizens_cta')}</Link>
          </nav>
        </details>
        {['admin', 'moderator'].includes(user?.role) && <Link className="text-sm text-blue-700 hover:underline" href="/admin/persons/create">+ Νέο πρόσωπο</Link>}
      </header>
      <DirectoryFilters params={params} data={directory} loading={loading} change={change} home={user?.homeLocation}>
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
          <input type="search" aria-label="Αναζήτηση προσώπων" placeholder="Όνομα, ιδιότητα ή θέμα" value={text}
            onChange={e => setText(e.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pl-12 pr-3 text-base focus:border-blue-500" />
        </div>
      </DirectoryFilters>

      <div ref={start} className="my-4 flex scroll-mt-24 flex-wrap items-center gap-2 text-sm">
        <span aria-live="polite" className="font-medium">{loading ? 'Φόρτωση…' : error ? '' : total === 1 ? '1 πρόσωπο' : total + ' πρόσωπα'}</span>
        {query && <button type="button" className="inline-flex min-h-10 items-center gap-1 text-blue-700 hover:underline" onClick={() => change('clear')}>
          <XMarkIcon aria-hidden="true" className="h-4 w-4" />Καθαρισμός
        </button>}
        <div className="ml-auto flex rounded-xl border border-brand-border bg-white p-1" role="group" aria-label="Προβολή αποτελεσμάτων">
          {[[true, 'Πίνακας', TableCellsIcon], [false, 'Κάρτες', Squares2X2Icon]].map(([isTable, label, Icon]) => (
            <button type="button" key={label} aria-label={label} title={label} aria-pressed={table === isTable}
              onClick={() => change('view', isTable ? '' : 'cards')}
              className="flex min-h-9 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-gray-600 aria-pressed:bg-sand aria-pressed:text-blue-700 sm:px-3">
              <Icon aria-hidden="true" className="h-5 w-5" /><span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>
      {loading && !profiles.length ? <SkeletonLoader type="card" count={6} /> : error ? (
        <div role="alert">Δεν ήταν δυνατή η φόρτωση του καταλόγου. <button type="button" className="text-blue-700 underline" onClick={() => refetch()}>Δοκιμάστε ξανά</button></div>
      ) : !profiles.length ? (
        <p className="rounded-xl border bg-white p-8 text-center text-slate-600">Δεν βρέθηκαν πρόσωπα με αυτά τα κριτήρια στον κατάλογο.</p>
      ) : table ? (
        <ResearchTable profiles={profiles} showResidence={params.has('location')} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {profiles.map(p => {
            const first = p.first;
            return (
              <article key={p.id} className="flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 [overflow-wrap:anywhere]">
                <Portrait person={p} />
                <Link className="group min-w-0 flex-1" href={p.href} prefetch={false} aria-label={p.name}>
                  <h2 className="font-semibold group-hover:text-blue-700">{p.name}</h2>
                  {p.username && <p className="text-sm text-slate-500">@{p.username}</p>}
                  {first && <p className="mt-1 text-sm font-medium text-blue-800">{roleTitle(first)}</p>}
                  {first && <p className="text-xs text-slate-500">{period(first)}</p>}
                  {p.location && (params.has('location') || !first?.area) && <p className="mt-1 text-xs text-gray-600">Κατοικία · {p.location}</p>}
                  <p className="mt-1 text-sm text-slate-600">{[...p.parties, first?.subject].filter(Boolean).join(' · ')}</p>
                  {p.expertise.length > 0 && <p className="mt-1 text-xs text-indigo-700">{p.expertise.slice(0, 2).join(' · ')}</p>}
                  {p.bio && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{p.bio}</p>}
                </Link>
              </article>
            );
          })}
        </div>
      )}
      <Pagination currentPage={page} totalPages={totalPages} onPageChange={n => change('page', n)}
        onPrevious={() => change('page', page - 1)} onNext={() => change('page', page + 1)}
        label="Σελίδες αποτελεσμάτων" previousLabel="Προηγούμενη" nextLabel="Επόμενη" />
    </div>
  );
}
