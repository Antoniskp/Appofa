'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations, useFormatter } from 'next-intl';
import { ShieldCheckIcon, LockClosedIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api/client';
import { bands, priorities, minimum } from '@/lib/borrowers.json';

const panel = 'rounded-2xl border border-brand-border bg-white p-5 sm:p-7';
const input = 'mt-2 block w-full rounded-xl border border-stone-300 bg-white p-3 text-base';
const primary = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#80462f] px-5 py-3 font-semibold text-white hover:bg-[#693a28] disabled:opacity-50';

function Calculator() {
  const t = useTranslations('borrowerHub');
  const format = useFormatter();
  const [claim, setClaim] = useState('');
  const [offer, setOffer] = useState('');
  const valid = +claim > 0 && +offer >= 0 && +offer <= +claim;
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">{t('calc')}</h2>
      <p className="mt-2 text-sm text-stone-600">{t('local')}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">{t('claim')}
          <input type="number" inputMode="decimal" autoComplete="off" min="0.01" step="0.01" className={input}
            value={claim} onChange={event => setClaim(event.target.value)} />
        </label>
        <label className="text-sm font-medium">{t('offer')}
          <input type="number" inputMode="decimal" autoComplete="off" min="0" step="0.01" className={input}
            value={offer} onChange={event => setOffer(event.target.value)} />
        </label>
      </div>
      <output className="mt-3 block font-bold text-teal-900">
        {claim && offer && (valid ? format.number(1 - offer / claim, { style: 'percent', maximumFractionDigits: 2 }) : t('invalid'))}
      </output>
    </section>
  );
}

function Group({ group, signedIn, busy, onSave }) {
  const t = useTranslations('borrowerHub');
  const [priority, setPriority] = useState(group.membership?.priority ?? null);
  const [band, setBand] = useState(group.membership?.band ?? null);
  const peak = Math.max(1, ...group.reports);
  return (
    <form onSubmit={event => { event.preventDefault(); onSave({ priority, band }); }}>
      <fieldset disabled={busy || !signedIn} className="grid min-w-0 gap-5 lg:grid-cols-2">
        <section className={panel}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold">{t('actions')}</h2>
            <span className="text-sm text-stone-600">{t('votes')}</span>
          </div>
          <p className="my-4 text-sm text-stone-600">{t('vote')}</p>
          {priorities.map((key, index) => (
            <label key={key} className={`mb-2 flex min-h-14 items-center gap-3 rounded-xl border p-3 ${priority === key ? 'border-teal-700 bg-teal-50' : 'border-stone-200'}`}>
              <input className="size-4 shrink-0 accent-teal-800" type="radio" name="priority"
                checked={priority === key} onChange={() => setPriority(key)} />
              <span className="flex-1">{t(key)}</span>
              <strong>{group.votes[index] ?? '—'}</strong>
            </label>
          ))}
          {signedIn && <label className="flex min-h-11 items-center gap-3 px-3 text-sm">
            <input type="radio" className="size-4 accent-teal-800" name="priority"
              checked={priority === null} onChange={() => setPriority(null)} />
            {t('clear')}
          </label>}
        </section>
        <section className={panel}>
          <h2 className="text-xl font-bold">{t('results')}</h2>
          <p className="my-4 text-sm text-stone-600">{t('note')}</p>
          <div className="text-right text-xs font-medium text-stone-600">{t('reports')}</div>
          {bands.map((label, index) => (
            <div key={label} className="flex items-center gap-4 py-2 text-sm tabular-nums">
              <span className="w-20">{label}</span>
              <div className="h-2 flex-1 rounded bg-stone-100">
                <div className="h-full rounded bg-teal-700" style={{ width: (group.reports[index] / peak * 100) + '%' }} />
              </div>
              <strong className="min-w-6 text-right">{group.reports[index] ?? '—'}</strong>
            </div>
          ))}
          {signedIn && <label className="mt-4 block text-sm font-medium">{t('report')}
            <select className={input} value={band ?? ''} onChange={event => setBand(event.target.value === '' ? null : Number(event.target.value))}>
              <option value="">{t('none')}</option>
              {bands.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select>
          </label>}
        </section>
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        {signedIn ? <>
          <button className={primary} disabled={busy}>{t(group.membership ? 'save' : 'join')} · {group.servicer}</button>
          {group.membership && <button className="min-h-11 text-sm text-red-800 underline" type="button" disabled={busy}
            onClick={() => { if (window.confirm(t('confirm'))) onSave(null); }}>{t('leave')}</button>}
        </> : <Link className={primary} href="/login?next=/funds">{t('login')}</Link>}
      </div>
    </form>
  );
}

function Groups({ signedIn }) {
  const t = useTranslations('borrowerHub');
  const [summary, setSummary] = useState([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const group = summary[selected];

  useEffect(() => {
    let active = true;
    apiRequest('/api/borrowers', { cache: 'no-store' }).then(data => {
      if (!active) return;
      setSummary(data.summary);
      setSelected(Math.max(0, data.summary.findIndex(row => row.membership)));
      setStatus('');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [attempt]);

  async function save(values) {
    setBusy(true);
    setStatus('');
    try {
      const data = await apiRequest('/api/borrowers/' + group.servicer, values
        ? { method: 'PUT', body: JSON.stringify(values) } : { method: 'DELETE' });
      setSummary(data.summary);
      setStatus(values ? 'saved' : 'left');
    } catch {
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      {group && <>
        <h2 className="mb-3 text-lg font-bold">{t('groups')}</h2>
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {summary.map((row, index) => (
            <button key={row.servicer} disabled={busy} aria-pressed={selected === index}
              onClick={() => { setSelected(index); setStatus(''); }}
              className={`rounded-xl border p-4 text-left ${selected === index ? 'border-teal-900 bg-teal-900 text-white' : 'border-brand-border bg-white hover:border-teal-700'}`}>
              <span className="flex items-center justify-between text-lg font-bold">{row.servicer}
                {row.membership && <CheckCircleIcon className="size-5" aria-label={t('mine')} aria-hidden={false} />}
              </span>
              <span className="text-sm">{t('members')} · {row.members ?? '—'}</span>
            </button>
          ))}
        </div>
        <p className="mb-5 flex gap-2 text-sm leading-6 text-stone-700">
          <LockClosedIcon className="mt-1 size-4 shrink-0" />{t('privacy', { min: minimum })}
        </p>
        <Group key={group.servicer + Boolean(group.membership)} group={group} signedIn={signedIn} busy={busy} onSave={save} />
      </>}
      <div role="status" className={status === 'error' ? 'mt-3 text-red-800' : 'mt-3 text-teal-900'}>
        {status && t(status)}
        {!group && status === 'error' && <button className="ml-3 underline" onClick={() => { setStatus('loading'); setAttempt(attempt + 1); }}>{t('retry')}</button>}
      </div>
    </section>
  );
}

export default function BorrowerHub() {
  const { user, loading } = useAuth();
  const t = useTranslations('borrowerHub');
  return (
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6">
      <header className="flex items-center justify-between gap-6 rounded-3xl bg-[#163d38] p-6 text-white sm:p-10">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('title')}</h1>
          <p className="mt-4 max-w-2xl leading-7 text-teal-50">{t('intro')}</p>
        </div>
        <ShieldCheckIcon className="hidden size-28 shrink-0 text-teal-200 sm:block" />
      </header>
      {loading ? <p>{t('loading')}</p> : <Groups key={user?.id ?? 'guest'} signedIn={Boolean(user)} />}
      <Calculator key={'calculator-' + (user?.id ?? 'guest')} />
    </div>
  );
}
