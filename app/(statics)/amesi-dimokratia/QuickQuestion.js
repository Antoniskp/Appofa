'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

export default function QuickQuestion() {
  const t = useTranslations('directDemocracy');
  const [answer, setAnswer] = useState('');
  return (
    <fieldset className="min-w-0 rounded-2xl bg-white p-5 text-charcoal sm:p-6">
      <legend className="sr-only">{t('quiz')}</legend>
      <p className="text-sm font-bold text-copper">{t('challenge')}</p>
      <p className="mt-2 text-xl font-bold leading-snug">{t('quiz')}</p>
      <div className="my-4 flex flex-wrap gap-2">
        {['swiss', 'irish', 'paris'].map(key => (
          <button key={key} type="button" aria-pressed={answer === key} onClick={() => setAnswer(key)}
            className="min-h-11 rounded-lg border border-stone-300 px-3 font-semibold hover:border-teal-700 aria-pressed:bg-teal-900 aria-pressed:text-white">
            {t(key + '.place')}
          </button>
        ))}
      </div>
      <p className="text-sm leading-relaxed" role="status">{answer ? t(answer + '.answer') : t('practice')}</p>
    </fieldset>
  );
}
