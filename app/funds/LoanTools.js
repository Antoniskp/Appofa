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

export function DealExplorer({ locale, labels }) {
  const [query, setQuery] = useState('');
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const rows = deals.filter(row => normalize([row.bank, row.buyer, row.date, labels[row.type]].join(' ')).includes(normalize(query.trim())));
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return <>
    <label className="block text-sm font-semibold">{labels.search}
      <input type="search" autoComplete="off" className="mt-2 block min-h-11 w-full rounded-xl border border-stone-300 px-4 text-base font-normal"
        placeholder="Eurobank, Intrum, Galaxy…" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <p className="my-3 text-sm text-stone-600" role="status">{rows.length} / {deals.length} · {labels.dates}</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(row => {
        const sale = ['principal', 'book', 'company'].includes(row.basis);
        return <article key={row.date} className="flex flex-col gap-2 rounded-xl border border-brand-border p-4">
          <time dateTime={row.date} className="text-sm text-stone-600">{date.format(new Date(row.date))}</time>
          <h3 className="font-bold">{row.bank} → {row.buyer}</h3>
          <p className="text-sm leading-6">{labels[row.type]}</p>
          <div className="mt-auto rounded-lg bg-stone-50 p-3">
            <p className="text-sm">{labels.base} ≈ {euro.format(row.millions * 1e6)}</p>
            <p className="my-1 font-semibold">{row.percent.toLocaleString(locale)}% · {labels[row.basis]}</p>
            {sale && <p className="text-lg font-bold text-teal-900">{labels.estimate} ≈ {euro.format(row.millions * 1e6 * row.percent / 100)}</p>}
          </div>
          <a className="py-2 text-sm font-semibold text-teal-900 underline" target="_blank" rel="noreferrer" href={row.href}>{labels.source} ↗</a>
        </article>;
      })}
    </div>
    <p className="mt-4 text-sm leading-6 text-stone-700">{labels.math}</p>
  </>;
}
