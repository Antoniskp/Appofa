'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowDownTrayIcon, ShareIcon } from '@heroicons/react/24/outline';
import ShareModal from '@/components/ui/ShareModal';

export default function QuizShare() {
  const t = useTranslations('policyQuiz');
  const locale = useLocale();
  const trigger = useRef(null);
  const [shareUrl, setShareUrl] = useState('');

  async function share() {
    const url = new URL('/quiz', window.location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ title: t('headline'), text: t('intro'), url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    setShareUrl(url);
  }

  return (
    <div className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-[#103e40]">
      <div className="flex flex-wrap items-center gap-x-5">
        <button ref={trigger} type="button" onClick={share} className="inline-flex min-h-11 items-center gap-2 font-bold hover:underline">
          <ShareIcon className="h-5 w-5" aria-hidden="true" />{t('share')}
        </button>
        <a href={`/quiz/card/${locale}`} download="appofasi-quiz.png" className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline">
          <ArrowDownTrayIcon className="h-5 w-5" aria-hidden="true" />{t('download')}
        </a>
      </div>
      <p>{t('share_privacy')}</p>
      {shareUrl && <ShareModal url={shareUrl} title={t('headline')} shareText={t('headline')} onClose={() => {
        setShareUrl('');
        trigger.current?.focus();
      }} />}
    </div>
  );
}
