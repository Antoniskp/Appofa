'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AcademicCapIcon, AdjustmentsHorizontalIcon, BriefcaseIcon, BuildingLibraryIcon, BuildingOffice2Icon,
  HeartIcon, MagnifyingGlassIcon, MapIcon, MusicalNoteIcon, NewspaperIcon, ScaleIcon, TrophyIcon, UsersIcon,
} from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useAuth } from '@/lib/auth-context';
import { categories, roleTitle, period } from '@/lib/personDirectory';
import Pagination from '@/components/ui/Pagination';
import UserAvatar from '@/components/user/UserAvatar';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import LocationFilterBreadcrumb from '@/components/ui/LocationFilterBreadcrumb';

const icons = {
  politics: BuildingLibraryIcon, local: BuildingOffice2Icon, media: NewspaperIcon, science: AcademicCapIcon,
  sports: TrophyIcon, business: BriefcaseIcon, culture: MusicalNoteIcon, justice: ScaleIcon, society: UsersIcon, health: HeartIcon,
};
const labels = {
  role: 'Ιδιότητα', org: 'Φορέας', area: 'Περιοχή', party: 'Κόμμα', subject: 'Θέμα',
  expertise: 'Εξειδίκευση', year: 'Έτος θητείας',
};
const specific = {
  politics: { area: 'Περιφέρεια / περιοχή', org: 'Υπουργείο ή φορέας' },
  local: { area: 'Δήμος ή περιφέρεια' }, science: { org: 'Ίδρυμα', subject: 'Κλάδος' },
  media: { org: 'Μέσο', subject: 'Ρεπορτάζ' }, sports: { org: 'Ομάδα', subject: 'Άθλημα' },
  business: { org: 'Επιχείρηση', subject: 'Κλάδος' },
};
function Portrait({ person }) {
  return <UserAvatar user={{ ...person, username: person.name, avatar: person.photo }} size="h-14 w-14" textSize="text-lg" expandable />;
}

export default function PersonDirectory() {
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const t = useTranslations('users');
  const { data: stats } = useAsyncData(async () => (await authAPI.getPublicUserStats()).data, []);
  const start = useRef(null);
  const category = params.get('category') || '';
  const query = params.toString();
  const search = params.get('search') || params.get('q') || '';
  const [text, setText] = useState(search);
  const [expanded, setExpanded] = useState(false);
  const [locationPath, setLocationPath] = useState([]);
  useEffect(() => { setText(search); }, [search]);

  const { data, loading, error, refetch } = useAsyncData(async () => {
    if (authLoading) return null;
    const request = Object.fromEntries(params);
    // Old bookmarks must not silently restrict the directory by tenure status.
    delete request.status;
    const response = await authAPI.getDirectory(request);
    return { ...response.data, viewer: user?.id, requestedRole: request.role };
  }, [query, authLoading, user?.id]);
  const ready = !authLoading && data?.viewer === user?.id;
  const { profiles = [], filters = {}, total = 0, page = 1, totalPages = 0 } = ready ? data || {} : {};
  const visibleFilters = Object.entries(filters).filter(([key]) => Object.hasOwn(labels, key));
  const resolvedRole = data?.requestedRole === params.get('role') && data?.selectedRole;
  const activeFilters = Object.keys(labels).filter(key => key !== 'role' && params.has(key)).length;

  const change = useCallback((key, value) => {
    const next = new URLSearchParams(window.location.search);
    next.delete('page');
    next.delete('compare');
    next.delete('status');
    if (resolvedRole) next.set('role', resolvedRole);
    if (key === 'search') next.delete('q');
    if (key === 'category' || key === 'role' || key === 'clear') {
      for (const id of Object.keys(labels)) next.delete(id);
    }
    if (key === 'clear') {
      next.delete('search');
      next.delete('location');
      next.delete('q');
      setText('');
      setLocationPath([]);
      next.delete('category');
    } else if (value) next.set(key, value);
    else next.delete(key);
    const href = next.size ? '/users?' + next : '/users';
    if (key === 'search') window.history.replaceState(null, '', href);
    else window.history.pushState(null, '', href);
    if (key === 'page') start.current?.scrollIntoView({ block: 'start' });
  }, [resolvedRole]);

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
            {Number.isInteger(stats?.registeredUsers) && (
              <span className="text-sm text-slate-500">{stats.registeredUsers} {t('stats_community_members')}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">{t('subtitle')}</p>
        </div>
        <nav className="flex flex-wrap gap-4 text-sm font-medium text-blue-700">
          <Link className="inline-flex items-center gap-1.5 hover:underline" href="/parliamentarians"><MapIcon className="h-5 w-5" />Εκλογικός χάρτης</Link>
          <Link className="hover:underline" href="/candidates">Υποψήφιοι</Link>
          <Link className="hover:underline" href="/creators">Δημιουργοί</Link>
          <Link className="hover:underline" href="/worthy-citizens">{t('worthy_citizens_cta')}</Link>
          {['admin', 'moderator'].includes(user?.role) && <Link className="hover:underline" href="/admin/persons/create">+ Νέο πρόσωπο</Link>}
        </nav>
      </header>
      <section aria-label="Αναζήτηση και φίλτρα" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
          <input type="search" aria-label="Αναζήτηση προσώπων" placeholder="Όνομα, ιδιότητα ή θέμα" value={text}
            onChange={e => setText(e.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pl-12 pr-3 text-base focus:border-blue-500" />
        </div>
        <select aria-label="Κατηγορία" className="mt-3 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm sm:hidden"
          value={category} onChange={e => change('category', e.target.value)}>
          <option value="">Όλες οι κατηγορίες</option>
          {categories.map(([id, group]) => <option key={id} value={id}>{group.label}</option>)}
        </select>
        <div className="mt-4 hidden flex-wrap gap-2 sm:flex" role="group" aria-label="Κατηγορία">
          {[['', { label: 'Όλα' }], ...categories].map(([key, { label }]) => {
            const Icon = icons[key];
            return (
              <button type="button" key={key} aria-pressed={category === key} onClick={() => change('category', key)}
                className={'inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ' +
                  (category === key ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 text-slate-700 hover:border-blue-400 hover:bg-blue-50')}>
                {Icon && <Icon aria-hidden="true" className="h-4 w-4" />}{label}
              </button>
            );
          })}
        </div>
        <div id="people-filters" className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleFilters.map(([key, values]) => {
            const value = (key === 'role' && resolvedRole) || params.get(key) || '';
            if (!values.length && !value) return null;
            const options = values.map(v => Array.isArray(v) ? v : [v, v]);
            return (
              <label key={key} className={'mt-3 min-w-0 text-xs font-medium text-slate-600 ' + (key !== 'role' && !expanded ? 'hidden sm:block' : '')}>
                {specific[category]?.[key] || labels[key]}
                <select value={value} onChange={e => change(key, e.target.value)}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900">
                  <option value="">{key === 'role' ? 'Όλες οι ιδιότητες' : 'Χωρίς περιορισμό'}</option>
                  {value && !options.some(([id]) => id === value) && <option value={value}>{value}</option>}
                  {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              </label>
            );
          })}
        </div>
        {visibleFilters.some(([key, values]) => key !== 'role' && values.length) && (
          <button type="button" className="mt-2 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-blue-700 sm:hidden"
            aria-controls="people-filters" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <AdjustmentsHorizontalIcon className="h-4 w-4" />
            {expanded ? 'Λιγότερα φίλτρα' : 'Περισσότερα φίλτρα'}{activeFilters > 0 && ' (' + activeFilters + ')'}
          </button>
        )}
        {(user?.homeLocation || params.has('location')) && <div className="mt-3">
          {params.has('location') && String(locationPath.at(-1)?.id) !== params.get('location') ?
            <button type="button" className="text-sm text-blue-700" onClick={() => change('location', '')}>Αφαίρεση φίλτρου κατοικίας ×</button> :
            <LocationFilterBreadcrumb path={params.has('location') ? locationPath : []} onChange={(id, path) => {
              setLocationPath(path);
              change('location', id);
            }} />}
        </div>}
      </section>

      <div ref={start} className="my-4 flex scroll-mt-24 flex-wrap items-center justify-between gap-3 text-sm">
        <span aria-live="polite" className="font-medium">{loading ? 'Φόρτωση…' : error ? '' : total === 1 ? '1 πρόσωπο' : total + ' πρόσωπα'}</span>
        <button type="button" className="inline-flex items-center gap-1 py-1 text-blue-700 hover:underline" onClick={() => change('clear')}>
          <AdjustmentsHorizontalIcon className="h-4 w-4" />Καθαρισμός φίλτρων
        </button>
      </div>
      {loading && !profiles.length ? <SkeletonLoader type="card" count={6} /> : error ? (
        <div role="alert">Δεν ήταν δυνατή η φόρτωση του καταλόγου. <button type="button" className="text-blue-700 underline" onClick={() => refetch()}>Δοκιμάστε ξανά</button></div>
      ) : !profiles.length ? (
        <p className="rounded-xl border bg-white p-8 text-center text-slate-600">Δεν βρέθηκαν πρόσωπα με αυτά τα κριτήρια στον κατάλογο.</p>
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
                  <p className="mt-1 text-sm text-slate-600">{[...p.parties, !first?.area && p.location, first?.subject].filter(Boolean).join(' · ')}</p>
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
