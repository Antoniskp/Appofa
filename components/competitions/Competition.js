'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { apiRequest } from '@/lib/api/client';
import { CheckIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { Summary, Highlights, Leaderboard, panel } from './Standings';
import SuggestPerson from './SuggestPerson';
import Person, { personName } from './Person';
import { useRound } from './useRound';

const action = 'rounded-full bg-stone-900 px-4 py-2 text-sm font-bold text-white hover:bg-stone-700 disabled:opacity-50';

function Ballot({ admin, category, data, refresh, user }) {
  const input = useRef(null);
  const [changing, setChanging] = useState(false);
  const t = useTranslations('competitions');
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const current = admin ? data.pick : data.vote;

  useEffect(() => {
    if (changing) input.current?.focus();
  }, [changing]);

  useEffect(() => {
    const term = query.trim().replace(/^@/, '').trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await apiRequest('/api/competitions/search?q=' + encodeURIComponent(term), { signal: controller.signal });
        if (!controller.signal.aborted) setPeople(result.people);
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  async function save(personId) {
    setBusy(true);
    try {
      await apiRequest('/api/competitions/' + category + (admin ? '/pick' : '/vote'), {
        method: personId ? 'PUT' : 'DELETE',
        body: JSON.stringify({ personId, round: data.round }),
      });
      setQuery('');
      setPeople(null);
      setChanging(false);
      setStatus('saved');
      await refresh();
    } catch (error) {
      setStatus(error.status === 409 ? 'expired' : 'error');
      if (error.status === 409) await refresh();
    } finally { setBusy(false); }
  }


  const suggestions = (data.suggestions || []).filter(person =>
    person.id !== current?.id && !data.leaders.some(row => row.person.id === person.id)).slice(0, 3);

  function choice(person) {
    const selected = current?.id === person.id;
    const label = t(selected ? 'selected' : admin ? 'choose' : 'vote');
    return (
      <button className={selected ? 'inline-flex items-center gap-1 text-sm font-bold text-emerald-800' : action}
        disabled={busy || selected} aria-label={label + ' · ' + personName(person)} onClick={() => save(person.id)}>
        {selected && <CheckIcon className="size-5" />}{label}
      </button>
    );
  }
  const voteButton = person => user && !admin ? choice(person) : null;
  const searching = query.trim().replace(/^@/, '').trim().length >= 2;
  const results = searching ? people : (!query && !admin ? suggestions : []);
  return (
    <>
      <Summary {...{ data, category, refresh }} />
      <Highlights {...{ data, voteButton }} />
      {user ? (
        <section className={panel + ' space-y-4'}>
          <h2 className="font-serif text-2xl font-bold">{t(admin ? 'manage' : 'mine')}</h2>
          {!admin && current && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2"><CheckIcon className="size-6 shrink-0 text-emerald-700" /><Person person={current} /></div>
              {!changing && <button className="font-semibold underline" onClick={() => setChanging(true)}>{t('change')}</button>}
            </div>
          )}
          {admin && current && <button className="text-red-700 underline" disabled={busy} onClick={() => save(null)}>{t('remove')}</button>}
          <div hidden={!admin && current && !changing}>
            <label className="flex items-center gap-3 rounded-xl border border-stone-300 px-4 focus-within:ring-2 focus-within:ring-amber-600">
              <MagnifyingGlassIcon className="size-5 shrink-0" />
              <input ref={input} type="search" maxLength={80} disabled={busy} value={query} aria-label={t('search')} placeholder={t('search')}
                className="min-w-0 flex-1 py-3 outline-none"
                onChange={event => { setQuery(event.target.value); setPeople(null); setStatus(''); }} />
            </label>
            {query && !searching && <p className="mt-2 text-sm">{t('minimum')}</p>}
            {searching && !people && !status && <p role="status">{t('loading')}</p>}
            {people?.length === 0 && <p className="my-3">{t('none')}</p>}
            {people?.length === 0 && !admin && <SuggestPerson name={query.trim()} />}
            {!query && !admin && suggestions.length > 0 && <h3 className="mt-5 font-semibold">{t('suggested')}</h3>}
            <div className={searching ? 'divide-y' : 'grid gap-3 lg:grid-cols-3'}>
              {results?.map(person => (
                <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <Person person={person} />
                  {choice(person)}
                </div>
              ))}
            </div>
          </div>
          {admin && <Link className="inline-block underline" href="/admin/persons/create">{t('create')}</Link>}
        </section>
      ) : <Link className={action + ' inline-block'} href={buildAuthPath('/login', '/competitions')}>{t('login')}</Link>}
      <div role="status" className="empty:hidden text-sm font-semibold">{busy ? t('saving') : status && t(status)}</div>
      <Leaderboard {...{ data, voteButton }} />
    </>
  );
}

function Round({ category, admin, user }) {
  const t = useTranslations('competitions');
  const { data, error, refetch } = useRound(category);
  if (error) return <button className={action} onClick={refetch}>{t('retry')}</button>;
  if (!data) return <p role="status">{t('loading')}</p>;
  return <Ballot key={data.round} {...{ category, admin, user, data }} refresh={refetch} />;
}

export default function Competition({ admin = false, initialCategory = 'day' }) {
  const t = useTranslations('competitions');
  const { user } = useAuth();
  const [category, setCategory] = useState(initialCategory);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 text-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-4xl font-bold">{t(admin ? 'manage' : 'title')}</h1>
        {user?.role === 'admin' && <Link href={admin ? '/competitions' : '/admin/competitions'} className="text-sm underline">{t(admin ? 'open' : 'manage')}</Link>}
      </div>
      <p className="text-lg text-stone-600">{t('question.' + category)}</p>
      <div className="grid grid-cols-3 gap-1 rounded-full border border-stone-300 bg-white p-1 sm:max-w-md">
        {['day', 'month', 'year'].map(key => (
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}
            className={'rounded-full px-1 py-2.5 text-sm font-semibold ' + (category === key ? 'bg-stone-900 text-white' : 'hover:bg-stone-100')}>
            {t('tabs.' + key)}
          </button>
        ))}
      </div>
      <Round key={category + '-' + user?.id} {...{ category, user, admin }} />
      <details className="text-sm text-stone-600"><summary className="cursor-pointer font-bold">{t('how')}</summary><p className="mt-2">{t('rules')}</p></details>
    </div>
  );
}
