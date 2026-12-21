'use client';

import { useTranslations } from 'next-intl';
import borrowers from '@/lib/borrowers.json';
import annual from '@/lib/borrowers/annual.json';

const { bands, categories } = borrowers;

function label(t, field, index) {
  if (field === 'band') return bands[index];
  const value = categories[field][index];
  return field === 'loan' ? t(value) : value;
}

export function PublicationFields({ value, onChange }) {
  const t = useTranslations('borrowerHub');
  const current = new Date().getUTCFullYear();
  return <div className="mt-4 space-y-3 text-sm">
    <label className="flex items-start gap-2 font-semibold">
      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-800" checked={Boolean(value)}
        onChange={event => onChange(event.target.checked ? { consent: true } : null)} />
      {t('optIn')}
    </label>
    <p>{t('notice')} <a href="#observatory" className="underline">{t('observatory')}</a></p>
    {value && <div className="grid gap-3 sm:grid-cols-2">
      {Object.keys(categories).concat('year').map(field =>
        <label key={field}>{t(field === 'year' ? 'agreed' : field)}
          <select required className="mt-1 block min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2"
            value={value[field] ?? ''} onChange={event =>
              onChange({ ...value, [field]: event.target.value === '' ? undefined : Number(event.target.value) })}>
            <option value="">—</option>
            {field === 'year' ? Array.from({ length: current - 1999 }, (_, i) =>
              <option key={i} value={current - i}>{current - i}</option>) :
              categories[field].map((_, i) => <option key={i} value={i}>{label(t, field, i)}</option>)}
          </select>
        </label>)}
    </div>}
  </div>;
}

export default function Observatory() {
  const t = useTranslations('borrowerHub');
  return <section id="observatory" className="scroll-mt-36 rounded-2xl border border-brand-border bg-white p-5 sm:p-7">
    <h2 className="text-xl font-bold">{t('observatory')}</h2>
    <p className="my-3 text-sm leading-6">{t('method')}</p>
    {!annual.length && <p className="mb-3 rounded-xl bg-teal-50 p-4 text-teal-950">{t('noData')}</p>}
    {annual.map(row => <article key={row.year + row.servicer} className="border-t py-4">
      <h3 className="font-bold">{row.servicer} · {row.year} · {t('sample')} {row.sample}</h3>
      <div className="grid gap-5 py-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(row.distributions).map(([field, counts]) => <div key={field}>
          <h4 className="mb-2 font-semibold">{t(field === 'band' ? 'range' : field)}</h4>
          {counts.map((count, i) => count > 0 && <div key={i} className="mb-2 text-sm">
            <div className="flex justify-between gap-2"><span>{label(t, field, i)}</span><strong>{count}</strong></div>
            <div className="h-2 rounded bg-teal-100"><div className="h-full rounded bg-teal-800" style={{ width: count * 100 / row.sample + '%' }} /></div>
          </div>)}
        </div>)}
      </div>
    </article>)}
    <a className="font-semibold text-teal-900 underline" href="#groups">{t('joinGroup')}</a>
  </section>;
}
