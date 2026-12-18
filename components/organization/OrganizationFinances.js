'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { PlusIcon } from '@heroicons/react/24/outline';
import { organizationAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import { decimalEuros, parseEuroCents, summarizeFinances } from '@/lib/utils/organizationFinances';

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal';
const errors = { DUPLICATE_DEBT: 'duplicateDebt', INVALID_SOURCE: 'invalidSource', STALE_ENTRY: 'conflict' };

function EntryForm({ entry, organization, onClose }) {
  const t = useTranslations('organizations.finance');
  const [kind, setKind] = useState(entry.kind || 'expense');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = new Date().toLocaleDateString('sv-SE');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amountCents = parseEuroCents(form.get('amount'));
    if (amountCents === null) return setError(t('invalidAmount'));
    const data = {
      kind, amountCents, version: entry.version, date: form.get('date'),
      description: form.get('description').trim(), sourceUrl: form.get('sourceUrl').trim(),
      published: form.has('published'),
    };
    if (!data.description) return setError(t('missingDescription'));
    if (data.published && !entry.published && !window.confirm(t('confirmPublish'))) return;
    await change(async () => {
      if (entry.id) await organizationAPI.updateFinanceEntry(organization.id, entry.id, data);
      else await organizationAPI.createFinanceEntry(organization.id, data);
    }, data.date);
  }

  async function change(action, date) {
    setBusy(true);
    setError('');
    try {
      await action();
      onClose(true, date);
    } catch (err) {
      setError(errors[err.code] ? t(errors[err.code]) : err.message);
      setBusy(false);
    }
  }

  function remove() {
    if (window.confirm(t('confirmDelete', { description: entry.description }))) {
      change(() => organizationAPI.deleteFinanceEntry(organization.id, entry.id, entry.version));
    }
  }

  return <form onSubmit={submit} className="rounded-xl border border-brand-border bg-ivory p-4">
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <legend className="text-base font-semibold">{t(entry.id ? 'edit' : 'add')}</legend>
      <div className="grid gap-3 font-medium sm:grid-cols-2">
        <label>{t('kind')}
          <select className={input} value={kind} onChange={event => setKind(event.target.value)}>
            {['expense', 'income', 'stateFunding', 'debt'].map(key => <option key={key} value={key}>{t(key)}</option>)}
          </select>
        </label>
        <label className="min-w-0">{t('date')}
          <input required className={input} type="date" name="date" defaultValue={entry.date || today} />
        </label>
        <label>{t('amount')}
          <input required className={input} inputMode="decimal" name="amount" maxLength={15}
            defaultValue={entry.id ? decimalEuros(entry.amountCents) : ''} placeholder="0.00" />
        </label>
        <label>{t('description')}
          <input required className={input} name="description" maxLength={300} defaultValue={entry.description} />
        </label>
      </div>
      <p className="text-stone-600">{t(kind === 'debt' ? 'debtHint' : 'amountHint')}</p>
      <label className="block font-medium">{t('sourceUrl')}
        <input type="url" name="sourceUrl" className={input} maxLength={2048} defaultValue={entry.sourceUrl || ''} placeholder="https://" />
      </label>
      {organization.isPublic && <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" className="h-4 w-4" name="published" defaultChecked={entry.published} />
        {t('publish')}
      </label>}
      <p className="text-stone-600">{t('privacy')}</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary">{t('save')}</button>
        <button type="button" className="btn-secondary" onClick={() => onClose(false)}>{t('cancel')}</button>
        {entry.id && <button type="button" className="ml-auto min-h-11 font-medium text-red-700" onClick={remove}>{t('delete')}</button>}
      </div>
    </fieldset>
  </form>;
}

function Summary({ entries, money, dateLabel, hint = 'summaryHint' }) {
  const t = useTranslations('organizations.finance');
  const { income, stateFunding, expense, net, debt } = summarizeFinances(entries);
  const cards = [
    ['totalIncome', income, t('includedFunding', { amount: money(stateFunding) })],
    ['expenses', expense],
    ['net', net],
    ['debt', debt?.amountCents, debt && t('asOf', { date: dateLabel(debt.date) })],
  ];
  return <div className="space-y-2">
    <dl className="grid gap-2 sm:grid-cols-2">
      {cards.map(([label, amount, detail]) => <div key={label} className="rounded-xl bg-ivory p-4">
        <dt className="font-medium text-stone-600">{t(label)}</dt>
        <dd className="mt-1">
          <strong className={`text-xl tabular-nums ${label === 'net' && amount < 0 ? 'text-red-700' : 'text-charcoal'}`}>{money(amount)}</strong>
          {detail && <span className="mt-1 block text-xs text-stone-600">{detail}</span>}
        </dd>
      </div>)}
    </dl>
    <p className="text-xs leading-relaxed text-stone-600">{t(hint)}</p>
  </div>;
}

async function publicLedger(slug) {
  const read = async path => {
    const response = await fetch(path, { credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new Error('Public finances unavailable');
    return (await response.json()).data;
  };
  const { organization } = await read('/api/organizations/' + encodeURIComponent(slug));
  if (!organization?.isPublic) throw new Error('Public finances unavailable');
  const { entries } = await read(`/api/organizations/${organization.id}/finances`);
  return { entries: entries.filter(entry => entry.published === true), canManage: false };
}

export default function OrganizationFinances({ organization, publicSlug, unavailable }) {
  const t = useTranslations('organizations.finance');
  const locale = useLocale();
  const section = useRef(null);
  const [editing, setEditing] = useState(null);
  const [year, setYear] = useState('');
  const [publicOnly, setPublicOnly] = useState(false);
  const { data, loading, error, refetch } = useAsyncData(
    async () => publicSlug ? publicLedger(publicSlug) : (await organizationAPI.getFinances(organization.id)).data,
    [organization?.id, publicSlug],
  );
  if (loading) return <p role="status">{t('loading')}</p>;
  if (error) return <p role="alert">{unavailable || error}</p>;
  const { entries, canManage } = data;
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dateLabel = date => dates.format(new Date(date));
  const money = cents => cents == null ? '—' : currency.format(decimalEuros(cents));
  if (publicSlug) {
    return <Summary entries={entries} money={money} dateLabel={dateLabel} hint="missingDataHint" />;
  }
  const visible = publicOnly ? entries.filter(entry => entry.published) : entries;
  const years = [...new Set(visible.map(entry => entry.date.slice(0, 4)))];
  const selectedYear = years.includes(year) ? year : '';
  const filtered = visible.filter(entry => entry.date.startsWith(selectedYear));

  function open(entry) {
    setEditing(entry);
    section.current?.scrollIntoView?.({ block: 'start' });
  }

  function close(changed, date) {
    setEditing(null);
    if (!changed) return;
    if (selectedYear && date) setYear(date.slice(0, 4));
    refetch();
  }

  return <section ref={section} className="scroll-mt-24 space-y-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{t('title')}</h2>
      {canManage && !editing && !publicOnly && <button type="button" className="btn-primary" onClick={() => open({})}>
        <PlusIcon className="h-4 w-4" />{t('add')}
      </button>}
    </div>
    {editing ? <EntryForm entry={editing} organization={organization} onClose={close} /> : <>
      {entries.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
        <select aria-label={t('year')} value={selectedYear} onChange={event => setYear(event.target.value)}
          className="min-h-11 rounded-lg border border-brand-border bg-white px-3">
          <option value="">{t('allYears')}</option>
          {years.map(value => <option key={value}>{value}</option>)}
        </select>
        {canManage && organization.isPublic && <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="h-4 w-4" checked={publicOnly} onChange={event => setPublicOnly(event.target.checked)} />
          {t('preview')}
        </label>}
      </div>}
      {!filtered.length ? <p className="rounded-xl border border-dashed border-brand-border p-6 text-center text-stone-600">
        {t(canManage && !publicOnly ? 'empty' : 'unpublished')}
      </p> : <>
        <Summary entries={filtered} money={money} dateLabel={dateLabel} />
        <ul className="divide-y divide-brand-border">
          {filtered.map(entry => <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
            <div className="min-w-0 flex-1 basis-40">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                <time dateTime={entry.date}>{dateLabel(entry.date)}</time>
                <span className="font-semibold">{t(entry.kind)}</span>
                {canManage && !publicOnly && <span className="rounded bg-ivory px-2 py-1">
                  {t(entry.published && organization.isPublic ? 'public' : 'private')}
                </span>}
              </div>
              <p className="mt-1 font-medium">{entry.description}</p>
              {entry.sourceUrl && <a className="text-blue-700 underline" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{t('source')}</a>}
            </div>
            <div className="text-right">
              <strong className="tabular-nums">{money(entry.amountCents)}</strong>
              {canManage && !publicOnly && <button type="button" onClick={() => open(entry)}
                className="ml-auto block min-h-11 font-medium text-blue-700 hover:underline">{t('edit')}</button>}
            </div>
          </li>)}
        </ul>
      </>}
    </>}
  </section>;
}
