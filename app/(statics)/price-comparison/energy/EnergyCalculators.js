'use client';

import { useState } from 'react';

const currency = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' });
const formClass = 'rounded-xl border border-brand-border bg-ivory p-4 sm:p-5';

function DecimalField({ name, label, placeholder, signed = false }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        className="mt-1 block min-h-11 w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-base"
        name={name}
        type="text"
        inputMode="decimal"
        pattern={signed ? '-?[0-9]+([.,][0-9]+)?' : '[0-9]+([.,][0-9]+)?'}
        title={signed ? 'Αριθμός με κόμμα ή τελεία για τα δεκαδικά, π.χ. 50,5.' : 'Μη αρνητικός αριθμός με κόμμα ή τελεία για τα δεκαδικά, π.χ. 5,50.'}
        maxLength={14}
        placeholder={placeholder}
        required
      />
    </label>
  );
}

function readDecimal(fields, name) {
  return Number(fields.get(name).replace(',', '.'));
}

export function SupplyCostCalculator() {
  const [results, setResults] = useState(null);

  function calculate(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const consumption = readDecimal(fields, 'consumption');
    const costs = ['a', 'b'].map(plan => (
      consumption * readDecimal(fields, `rate-${plan}`) + readDecimal(fields, `fee-${plan}`)
    ));
    setResults(costs);
  }

  return (
    <form className={formClass} onSubmit={calculate} onChange={() => setResults(null)} aria-labelledby="supply-estimate">
      <h3 id="supply-estimate" className="text-lg font-semibold">Εκτίμηση μηνιαίου κόστους προμήθειας</h3>
      <p className="mb-4 text-sm">
        Για προσφορές με μία ενιαία χρέωση ανά kWh. Υπολογίζονται η ενέργεια και το πάγιο, πριν από ΦΠΑ,
        ρυθμιζόμενες χρεώσεις και λοιπά τέλη.
      </p>
      <div className="max-w-xs">
        <DecimalField name="consumption" label="Μηνιαία κατανάλωση (kWh)" placeholder="300" />
      </div>
      <div className="my-4 grid gap-3 sm:grid-cols-2">
        {['a', 'b'].map((plan, index) => (
          <fieldset key={plan} className="min-w-0 space-y-3 rounded-lg border border-brand-border px-3 pb-3">
            <legend className="px-1 text-sm font-semibold">Προσφορά {index === 0 ? 'Α' : 'Β'}</legend>
            <DecimalField name={`rate-${plan}`} label="Χρέωση προμήθειας (€/kWh)" placeholder="0,15" />
            <DecimalField name={`fee-${plan}`} label="Μηνιαίο πάγιο (€)" placeholder="5" />
          </fieldset>
        ))}
      </div>
      <button className="btn-primary text-sm" type="submit">Σύγκρινε το κόστος</button>
      <div role="status" aria-atomic="true">
        {results && (
          <dl className="mt-4 grid gap-3 border-t border-brand-border pt-3 sm:grid-cols-2">
            {results.map((cost, index) => (
              <div key={index}>
                <dt className="text-sm">Προσφορά {index === 0 ? 'Α' : 'Β'}</dt>
                <dd className="text-xl font-semibold tabular-nums">{currency.format(cost)} / μήνα</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </form>
  );
}

export function SolarExportCalculator() {
  const [value, setValue] = useState(null);

  function calculate(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setValue(readDecimal(fields, 'export') * readDecimal(fields, 'price') / 1000);
  }

  return (
    <form className={formClass} onSubmit={calculate} onChange={() => setValue(null)} aria-labelledby="solar-estimate">
      <h3 id="solar-estimate" className="text-lg font-semibold">Εκτίμηση αξίας πλεονάσματος</h3>
      <p className="mb-4 text-sm">
        Βάλε τις kWh που αποζημιώνονται και την αντίστοιχη τιμή της σύμβασής σου. Αν η τιμή μεταβάλλεται,
        χρησιμοποίησε μέσο όρο σταθμισμένο με τις kWh που εξήγαγες σε κάθε διάστημα.
      </p>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <DecimalField name="export" label="Πλεόνασμα προς αποζημίωση (kWh)" placeholder="200" />
        <DecimalField name="price" label="Τιμή αποζημίωσης (€/MWh)" placeholder="50" signed />
      </div>
      <p className="mb-4 text-sm">Με υποθετική τιμή 50 €/MWh, οι 200 kWh αντιστοιχούν σε 10 € πριν από τυχόν φόρους ή κρατήσεις.</p>
      <button className="btn-primary text-sm" type="submit">Υπολόγισε την αξία</button>
      <div role="status" aria-atomic="true">
        {value !== null && (
          <p className="mt-4 border-t border-brand-border pt-3">
            <span className="text-sm">Εκτιμώμενη αξία πριν από φόρους και κρατήσεις</span>{' '}
            <strong className="text-xl tabular-nums">{currency.format(value)}</strong>
          </p>
        )}
      </div>
    </form>
  );
}