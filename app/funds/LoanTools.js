'use client';

import { useState } from 'react';
import deals from '@/lib/borrowers/deals.json';

const request = `Θέμα: Αίτημα αναλυτικής ενημέρωσης για σύμβαση πίστωσης

Παρακαλώ να μου γνωστοποιήσετε εγγράφως, μετά την ταυτοποίησή μου, τα εξής:

1. Τον σημερινό δικαιούχο της απαίτησης, τον διαχειριστή, τα στοιχεία επικοινωνίας τους και τα στοιχεία αδειοδότησης του διαχειριστή.
2. Τις ημερομηνίες και τη νομική βάση των μεταβιβάσεων. Αν διατίθενται, παρακαλώ να αναφέρετε τον κωδικό χαρτοφυλακίου, τα στοιχεία καταχώρισης και τυχόν χωριστό τίμημα για τη συγκεκριμένη απαίτηση.
3. Αντίγραφα της σύμβασης και των τροποποιήσεών της, τις καταβολές ανά ημερομηνία και τον τρόπο καταλογισμού τους.
4. Το σημερινό υπόλοιπο ανά κατηγορία (κεφάλαιο, συμβατικοί τόκοι, τόκοι υπερημερίας, προμήθειες, έξοδα και άλλες χρεώσεις) και τη μέθοδο υπολογισμού του επιτοκίου.

Παρακαλώ επιβεβαιώστε την παραλαβή και γνωστοποιήστε μου τον αριθμό πρωτοκόλλου και τη διαδικασία υποβολής παραπόνων.`;

export function RequestLetter({ labels }) {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(request);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }
  return <div className="mt-5 rounded-xl bg-teal-50 p-4">
    <h3 className="font-bold">{labels.title}</h3>
    <p className="my-2 text-sm leading-6">{labels.note}</p>
    <textarea lang="el" readOnly aria-label={labels.title} rows={7} value={request}
      onFocus={e => e.currentTarget.select()} className="w-full rounded-lg border border-teal-200 bg-white p-3 text-sm leading-6" />
    <button type="button" className="mt-2 min-h-11 rounded-xl bg-teal-900 px-4 font-semibold text-white" onClick={copy}>{labels.copy}</button>
    <p role="status" className="mt-1 text-sm">{labels[status]}</p>
  </div>;
}

function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ς', 'σ').replace(/[‐‑–]/g, '-');
}

function SearchableList({ items, labels, filterLabel, options, placeholder, children }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const terms = normalize(query.trim()).split(/\s+/);
  const rows = items.filter(({ category, keywords }) => {
    if (filter && category !== filter) return false;
    const haystack = normalize(keywords.join(' '));
    return terms.every(term => haystack.includes(term));
  });
  const control = 'mt-2 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-base font-normal';
  return <>
    <div className="grid items-end gap-3 text-sm font-semibold sm:grid-cols-[2fr_1fr]">
      <label>{labels.search}
        <input type="search" autoComplete="off" className={control} placeholder={placeholder}
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <label>{filterLabel}
        <select className={control} value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">{labels.all}</option>
          {options.map(option => <option key={option}>{option}</option>)}
        </select>
      </label>
    </div>
    <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
      <p role="status" className="text-stone-600">{rows.length} / {items.length} · {rows.length ? labels.dates : labels.empty}</p>
      {(query || filter) && <button type="button" className="font-semibold text-teal-900 underline"
        onClick={() => { setQuery(''); setFilter(''); }}>{labels.reset}</button>}
    </div>
    {children(rows)}
  </>;
}

export function DecisionLibrary({ labels, decisions }) {
  const items = decisions.map(row => ({
    ...row, category: row.court, keywords: [row.number, row.court, row.title, row.summary, row.date],
  }));
  return <div className="mb-7">
    <p className="my-3 text-sm leading-6">{labels.note}</p>
    <SearchableList items={items} labels={labels} filterLabel={labels.court} options={[labels.gr, labels.eu]} placeholder="3869/2010, C-415/11…">
      {rows => <div className="grid gap-3 md:grid-cols-2">
        {rows.map(row => <article key={row.number} className="flex flex-col gap-2 rounded-xl border border-brand-border p-4">
          <div className="flex flex-wrap justify-between gap-2 text-sm text-teal-900">
            <strong>{row.court} · {row.number}</strong>
            <time dateTime={row.date}>{row.displayDate}</time>
          </div>
          <h3 className="font-bold">{row.title}</h3>
          <p className="text-sm leading-6">{row.summary}</p>
          <a className="mt-auto py-2 text-sm font-semibold text-teal-900 underline" href={row.href} target="_blank" rel="noreferrer">
            {labels.full} · {row.number} ↗
          </a>
        </article>)}
      </div>}
    </SearchableList>
  </div>;
}

export function DealExplorer({ locale, labels }) {
  const items = deals.slice().sort((a, b) => b.date.localeCompare(a.date)).map(row => ({
    ...row, category: row.servicer, keywords: [row.bank, row.buyer, row.servicer, row.scope, row.date, labels[row.type]],
  }));
  const options = [...new Set(items.map(row => row.category).filter(Boolean))];
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return <>
    <p className="mb-4 text-sm leading-6">{labels.note}</p>
    <SearchableList items={items} labels={labels} filterLabel={labels.servicer} options={options} placeholder="Eurobank, Intrum, Galaxy…">
    {rows => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(row => {
        const sale = ['principal', 'book', 'company'].includes(row.basis);
        return <article key={row.bank + row.date} className="flex flex-col gap-2 rounded-xl border border-brand-border p-4">
          <time dateTime={row.date} className="text-sm text-stone-600">{date.format(new Date(row.date))}</time>
          <h3 className="font-bold">{row.bank} → {row.buyer}</h3>
          <p className="text-sm leading-6">{labels[row.type]}</p>
          {row.servicer && <a className="rounded-lg bg-teal-50 p-2 text-sm text-teal-900" href={row.servicerHref} target="_blank" rel="noreferrer">
            {labels.servicer} · <strong className="underline">{row.servicer} ↗</strong>
            {row.scope && <span className="block">{row.scope}</span>}
          </a>}
          <div className="mt-auto rounded-lg bg-stone-50 p-3">
            <p className="text-sm">{labels.base} ≈ {euro.format(row.millions * 1e6)}</p>
            <p className="my-1 font-semibold">{row.percent.toLocaleString(locale)}% · {labels[row.basis]}</p>
            {sale && <p className="text-lg font-bold text-teal-900">{labels.estimate} ≈ {euro.format(row.millions * 1e6 * row.percent / 100)}</p>}
          </div>
          <a className="py-2 text-sm font-semibold text-teal-900 underline" target="_blank" rel="noreferrer" href={row.href}>{labels.source} ↗</a>
        </article>;
      })}
    </div>}
    </SearchableList>
    <p className="mt-4 text-sm leading-6 text-stone-700">{labels.math}</p>
  </>;
}
