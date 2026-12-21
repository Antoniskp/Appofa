'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';

const blank = { principal: '', deposit: '0', months: '', rate: '0' };

export function quote({ principal, deposit, months, rate }) {
  const values = [principal, deposit, months, rate];
  if (values.some(value => !/^\d+(\.\d{1,2})?$/.test(value) || +value > 1e10) ||
      +principal <= 0 || +deposit > +principal || !Number.isInteger(+months) ||
      +months < 1 || +months > 600 || +rate > 100) return null;
  const balance = principal - deposit;
  const r = rate / 1200;
  const monthly = r ? balance * r / -Math.expm1(-months * Math.log1p(r)) : balance / months;
  const interest = r ? monthly * months - balance : 0;
  return { monthly, interest, total: +principal + interest };
}

export default function Compare() {
  const t = useTranslations('borrowerHub');
  const format = useFormatter();
  const money = value => format.number(value, { style: 'currency', currency: 'EUR' });
  const [plans, setPlans] = useState([blank, blank]);
  const results = plans.map(quote);
  return <section id="compare" className="scroll-mt-32 rounded-2xl bg-teal-950 p-5 text-white sm:p-7">
    <h2 className="text-2xl font-bold">{t('compare')}</h2>
    <p className="my-3 max-w-3xl text-sm leading-6 text-teal-50">{t('assumption')} {t('local')}</p>
    <div className="grid gap-4 md:grid-cols-2">
      {plans.map((plan, index) => <fieldset key={index} className="min-w-0 rounded-xl bg-white p-4 text-stone-900">
        <legend className="rounded-lg bg-teal-200 px-3 py-1 font-bold">{t('plan')} {'AB'[index]}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.keys(blank).map(field => <label key={field} className="flex flex-col justify-end gap-1 text-sm">
            {t(field)}
            <input type="number" min={field === 'months' ? 1 : 0} max={field === 'months' ? 600 : field === 'rate' ? 100 : 1e10}
              step={field === 'months' ? 1 : 0.01} inputMode={field === 'months' ? 'numeric' : 'decimal'} autoComplete="off"
              className="w-full rounded-lg border border-stone-300 p-2 text-base" value={plan[field]}
              onChange={event => setPlans(plans.map((item, i) => i === index ? { ...plan, [field]: event.target.value } : item))} />
          </label>)}
        </div>
        <div aria-live="polite" className="mt-4 border-t border-stone-200 pt-2">
          {results[index] ? Object.entries(results[index]).map(([key, value]) =>
            <div key={key} className="flex flex-wrap justify-between gap-2 py-1 text-sm last:font-bold last:text-teal-900">
              <span>{t(key)}</span><span>{money(value)}</span>
            </div>) : plan.principal && plan.months && <p className="text-red-800">{t('badPlan')}</p>}
        </div>
      </fieldset>)}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="font-bold">{results.every(Boolean) &&
        t('difference') + ' · ' + money(Math.abs(results[0].total - results[1].total))}</p>
      <button type="button" className="min-h-11 underline" onClick={() => setPlans([blank, blank])}>{t('reset')}</button>
    </div>
  </section>;
}
