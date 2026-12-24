'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { apiRequest } from '@/lib/api/client';
import Person from './Person';
import { useRound } from './useRound';

const action = 'rounded-full bg-blue-800 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50';

function Picker({ admin, category, data, refresh }) {
  const t = useTranslations('competitions');
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const current = admin ? data.pick : data.vote;

  useEffect(() => {
    const term = query.trim().replace(/^@/, '').trim();
    if (term.length === 1) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await apiRequest('/api/competitions/search?q=' + encodeURIComponent(term), { signal: controller.signal });
        if (!controller.signal.aborted) setPeople(result.people);
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }, term ? 300 : 0);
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
      if (query) setPeople(null);
      setStatus('saved');
      await refresh();
    } catch (error) {
      setStatus('error');
      if (error.status === 409) await refresh();
    } finally { setBusy(false); }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-bold">{t(admin ? 'manage' : 'mine')}</h2>
      {!admin && current && <Person person={current} />}
      {admin && current && <button className="text-red-700 underline" disabled={busy} onClick={() => save(null)}>{t('remove')}</button>}
      <input type="search" maxLength={80} disabled={busy} value={query} aria-label={t('search')} placeholder={t('search')}
        className="w-full rounded-lg border border-slate-300 p-3"
        onChange={event => { setQuery(event.target.value); setPeople(null); setStatus(''); }} />
      <div role="status">{status ? t(status) : people?.length === 0 ? t('none') : null}</div>
      {!query.trim() && people?.length > 0 && <h3 className="font-semibold">{t('users')}</h3>}
      {people?.map(person => (
        <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <Person person={person} />
          <button className={action} disabled={busy || current?.id === person.id} onClick={() => save(person.id)}>
            {t(current?.id === person.id ? 'selected' : admin ? 'choose' : 'vote')}
          </button>
        </div>
      ))}
      {admin && <Link className="inline-block text-blue-800 underline" href="/admin/persons/create">{t('create')}</Link>}
    </section>
  );
}

function Round({ category, admin, user }) {
  const t = useTranslations('competitions');
  const locale = useLocale();
  const { data, error, refetch } = useRound(category);
  if (error) return <button className={action} onClick={refetch}>{t('retry')}</button>;
  if (!data) return <p role="status">{t('loading')}</p>;
  const date = new Date(data.round).toLocaleDateString(locale, {
    timeZone: 'UTC', year: 'numeric', month: category !== 'year' ? 'long' : undefined,
    day: category === 'day' ? 'numeric' : undefined,
  });

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <div className="space-y-5">
        <section className="space-y-4 rounded-2xl bg-slate-950 p-6 text-white">
          <p className="text-sm font-bold text-amber-300">{t('pick')} · {date}</p>
          {data.pick ? <Person large person={data.pick} /> : <p>{t('pending')}</p>}
        </section>
        {user ? <Picker key={data.round} {...{ category, admin, data }} refresh={refetch} />
          : <Link className={action + ' inline-block'} href={buildAuthPath('/login', '/competitions')}>{t('login')}</Link>}
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-xl font-bold">{t('public')}</h2>
        {!data.leaders.length && <p>{t('empty')}</p>}
        <ol className="divide-y">
          {data.leaders.map(({ person, votes }) => (
            <li key={person.id} className="flex items-center justify-between gap-3 py-3">
              <Person person={person} />
              <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-sm font-bold text-blue-900">{t('votes', { count: Number(votes) })}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function Competition({ admin = false }) {
  const t = useTranslations('competitions');
  const { user } = useAuth();
  const [category, setCategory] = useState('day');
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 text-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-4xl font-bold">{t(admin ? 'manage' : 'title')}</h1>
        {user?.role === 'admin' && <Link href={admin ? '/competitions' : '/admin/competitions'} className="text-blue-800 underline">{t(admin ? 'open' : 'manage')}</Link>}
      </div>
      <p className="text-slate-600">{t('rules')}</p>
      <div className="flex flex-wrap gap-2">
        {['day', 'month', 'year'].map(key => (
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}
            className={category === key ? action : 'rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100'}>
            {t(key)}
          </button>
        ))}
      </div>
      <Round key={category + '-' + user?.id} {...{ category, user, admin }} />
    </div>
  );
}
