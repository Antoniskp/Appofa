'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

const fields = ['question', 'evidence', 'followUp'];

export default function ProposalDraft() {
  const t = useTranslations('directDemocracy');
  const [values, setValues] = useState({});
  const [status, setStatus] = useState('');
  const draft = fields.filter(key => values[key]?.trim())
    .map(key => t(key + 'Label') + '\n' + values[key].trim()).join('\n\n');

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <section id="proposal" className="scroll-mt-24 rounded-2xl border border-brand-border bg-white p-5 sm:p-8">
      <h2 className="text-2xl font-bold">{t('proposalTitle')}</h2>
      <p className="mt-2 text-stone-600">{t('local')}</p>
      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {fields.map(key => (
            <label key={key} className="block">
              <span className="font-semibold">{t(key + 'Label')}</span>
              <textarea rows={2} maxLength={1500} placeholder={t(key + 'Hint')}
                className="mt-1 block w-full rounded-lg border border-stone-400 p-3"
                value={values[key] || ''} onChange={event => {
                  setValues({ ...values, [key]: event.target.value });
                  setStatus('');
                }} />
            </label>
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-ivory p-5">
          <h3 className="font-bold">{t('preview')}</h3>
          <div className="flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{draft || t('empty')}</div>
          <button type="button" className="btn-primary disabled:opacity-50" onClick={copyDraft} disabled={!draft}>{t('copy')}</button>
          <p role="status" className="text-sm">{status && t(status)}</p>
          <Link className="btn-secondary text-center" href="/suggestions/new" target="_blank" rel="noopener">{t('propose')} ↗</Link>
        </div>
      </div>
      <details className="mt-5">
        <summary className="cursor-pointer font-semibold">{t('tips')}</summary>
        <ol className="mt-3 list-decimal space-y-3 pl-5">{fields.map(key => <li key={key}>{t(key)}</li>)}</ol>
      </details>
    </section>
  );
}
