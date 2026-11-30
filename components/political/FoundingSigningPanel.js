'use client';

import { createContext, useContext } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { useAsyncData } from '@/hooks/useAsyncData';
import { foundingInitiativeAPI } from '@/lib/api/foundingInitiative';
import FoundingInterestForm from './FoundingInterestForm';
import FoundingSignatureProgress from './FoundingSignatureProgress';

const SigningProgressContext = createContext(null);

export function FoundingSigningProvider({ children }) {
  const request = useAsyncData(() => foundingInitiativeAPI.getProgress());
  return <SigningProgressContext.Provider value={request}>{children}</SigningProgressContext.Provider>;
}

export function FoundingSigningActions() {
  const t = useTranslations('foundingInitiative');
  const { data, error } = useContext(SigningProgressContext);
  const progress = error ? null : data?.data;
  const digitalOpen = Boolean(progress?.document && progress.govGrEnabled);
  const stage = digitalOpen ? 'open' : progress?.document ? 'documentReady' : progress ? 'pending' : 'unknown';
  const note = digitalOpen ? 'open' : stage === 'pending' ? 'pending' : 'account';

  return (
    <div className="space-y-3 border-t border-white/20 pt-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
      <p role="status" className="text-sm font-semibold text-ivory">
        {error ? t('signingStage.unavailable') : t(`signingStage.${stage}`)}
      </p>
      <div className="flex flex-col items-start gap-2">
        <a href={digitalOpen ? '#digital-signing' : '#get-involved'} aria-describedby="founding-join-note"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-charcoal hover:bg-ivory focus-visible:outline-sand">
          {t(`signingActions.${stage}`)} <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
        </a>
        <a href="#proclamation" className="inline-flex min-h-11 items-center rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-sand">
          {t('documents.heroAction')}
        </a>
      </div>
      <p id="founding-join-note" className="text-sm leading-6 text-ivory">
        {t(`signingNotes.${note}`)}
      </p>
    </div>
  );
}

export default function FoundingSigningPanel() {
  const request = useContext(SigningProgressContext);

  return (
    <div className="mt-5 grid items-start gap-4 md:grid-cols-2">
      <FoundingInterestForm onInterestChange={request.refetch} />
      <FoundingSignatureProgress request={request} onInterestChange={request.refetch} headingLevel={3} />
    </div>
  );
}
