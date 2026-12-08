'use client';

import { useState } from 'react';

const offers = ['Α', 'Β'];
const currency = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-base';

function MoneyField({ name, label, placeholder, required = false }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        className={inputClass}
        name={name}
        type="text"
        inputMode="decimal"
        pattern="[0-9]+([.,][0-9]{1,2})?"
        title="Βάλε ποσό σε ευρώ, π.χ. 19,90."
        maxLength={10}
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}

function OfferFields({ index, label }) {
  const [hasDiscount, setHasDiscount] = useState(false);

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-brand-border px-3 pb-3">
      <legend className="px-1 text-sm font-semibold">Προσφορά {label}</legend>
      <MoneyField name={`monthly-${index}`} label="Κανονικό πάγιο (€/μήνα)" placeholder="29,90" required />
      <MoneyField name={`fees-${index}`} label="Εφάπαξ χρεώσεις (€)" placeholder="0" />
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-copper"
          checked={hasDiscount}
          onChange={event => setHasDiscount(event.target.checked)}
        />
        Η τιμή αλλάζει μετά τους πρώτους μήνες
      </label>
      {hasDiscount && (
        <>
          <label className="block text-sm font-medium">
            Μήνες εισαγωγικής τιμής
            <input className={inputClass} name={`discount-months-${index}`} type="number" min="1" max="120" required />
          </label>
          <MoneyField name={`discount-rate-${index}`} label="Εισαγωγική τιμή (€/μήνα)" placeholder="19,90" required />
        </>
      )}
    </fieldset>
  );
}

function readCents(fields, name) {
  return Math.round(Number((fields.get(name) || '0').replace(',', '.')) * 100);
}

export default function TelecomCostCalculator() {
  const [result, setResult] = useState(null);

  function calculate(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const months = Number(fields.get('months'));
    const totals = offers.map((_, index) => {
      const introductoryMonths = Math.min(months, Number(fields.get(`discount-months-${index}`)));
      return introductoryMonths * readCents(fields, `discount-rate-${index}`)
        + (months - introductoryMonths) * readCents(fields, `monthly-${index}`)
        + readCents(fields, `fees-${index}`);
    });
    setResult({ months, totals });
  }

  const difference = result && result.totals[0] - result.totals[1];

  return (
    <form
      className="rounded-xl border border-brand-border bg-ivory p-4 sm:p-5"
      onSubmit={calculate}
      onChange={() => setResult(null)}
      aria-labelledby="telecom-estimate"
    >
      <h3 id="telecom-estimate" className="text-lg font-semibold">Υπολογισμός κόστους δύο προσφορών</h3>
      <p className="mb-4 text-sm">
        Βάλε τις τελικές τιμές με φόρους. Άφησε κενές τις εφάπαξ χρεώσεις αν δεν υπάρχουν.
      </p>
      <label className="block max-w-xs text-sm font-medium">
        Περίοδος σύγκρισης (μήνες)
        <input className={inputClass} name="months" type="number" min="1" max="120" defaultValue="24" required />
      </label>
      <div className="my-4 grid items-start gap-3 sm:grid-cols-2">
        {offers.map((offer, index) => <OfferFields key={offer} index={index} label={offer} />)}
      </div>
      <button className="btn-primary text-sm" type="submit">Σύγκρινε το κόστος</button>
      <div role="status" aria-atomic="true">
        {result && (
          <div className="mt-4 border-t border-brand-border pt-3">
            <dl className="grid gap-3 sm:grid-cols-2">
              {result.totals.map((total, index) => (
                <div key={offers[index]}>
                  <dt className="text-sm">Προσφορά {offers[index]}</dt>
                  <dd>
                    <strong className="text-xl tabular-nums">{currency.format(total / 100)}</strong>{' '}
                    <span className="text-sm">συνολικά</span>
                  </dd>
                  <dd className="text-sm tabular-nums">
                    {currency.format(total / (100 * result.months))} / μήνα κατά μέσο όρο
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm font-semibold">
              {difference === 0
                ? 'Οι δύο προσφορές έχουν το ίδιο συνολικό κόστος.'
                : `Η προσφορά ${difference < 0 ? offers[0] : offers[1]} κοστίζει ${currency.format(Math.abs(difference) / 100)} λιγότερο στη συγκεκριμένη περίοδο.`}
            </p>
          </div>
        )}
      </div>
    </form>
  );
}
