'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { borrowerMeeting } from '@/lib/calendar/borrowerMeeting';
import borrowers from '@/lib/borrowers.json';

const { priorities } = borrowers;

export default function MeetingPlanner() {
  const { user, loading } = useAuth();
  const t = useTranslations('calendar');
  const hub = useTranslations('borrowerHub');
  const [goal, setGoal] = useState(priorities[0]);
  const [copyStatus, setCopyStatus] = useState('');
  const { title, items, description } = borrowerMeeting(t, goal);
  const text = title + '\n\n' + description;
  const href = '/events/new?category=borrowers&agenda=' + goal;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  return (
    <section id="organize" className="grid scroll-mt-36 overflow-hidden rounded-2xl border border-brand-border bg-white md:grid-cols-5">
      <div className="bg-teal-950 p-5 text-white sm:p-7 md:col-span-2">
        <h2 className="text-2xl font-bold">{t('planMeeting')}</h2>
        <p className="mt-2 text-sm leading-6 text-teal-100">{t('pickGoal')}</p>
        <div className="mt-5 grid gap-2">
          {priorities.map(key => <button key={key} type="button" aria-pressed={key === goal}
            onClick={() => { setGoal(key); setCopyStatus(''); }}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-teal-700 px-4 py-3 text-left text-sm font-semibold hover:border-white aria-pressed:bg-white aria-pressed:text-teal-950">
            {hub(key)}{key === goal && <ArrowRightIcon className="size-5 shrink-0" />}
          </button>)}
        </div>
      </div>
      <div className="p-5 sm:p-7 md:col-span-3">
        <h3 className="text-xl font-bold">{title}</h3>
        <ol className="my-4 space-y-3">
          {items.map((item, index) => <li key={index} className="flex items-baseline gap-3">
            <span className="rounded-md bg-teal-50 px-2 py-1 text-sm font-bold tabular-nums text-teal-900">0{index + 1}</span>
            <span>{item}</span>
          </li>)}
        </ol>
        <p className="text-sm text-stone-600">{t('meetingPrivacy')}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          {!loading && <Link prefetch={false} href={user ? href : buildAuthPath('/login', href)}
            className="inline-flex min-h-11 items-center rounded-xl bg-[#80462f] px-4 py-2 font-semibold text-white hover:bg-[#693a28]">
            {t(user ? 'proposeMeeting' : 'loginMeeting')}
          </Link>}
          <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-brand-border px-4 py-2 font-medium hover:bg-ivory">
            <ClipboardDocumentIcon className="size-5" />{t('copyMeeting')}
          </button>
        </div>
        <div role="status" className="mt-2 text-sm text-teal-900">
          {copyStatus === 'copied' && t('meetingCopied')}
          {copyStatus === 'manual' && <textarea readOnly aria-label={t('copyMeeting')} rows={6} value={text}
            onFocus={e => e.currentTarget.select()} className="w-full rounded-lg border p-3" />}
        </div>
      </div>
    </section>
  );
}
