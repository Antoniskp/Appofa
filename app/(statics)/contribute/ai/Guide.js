'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ClipboardDocumentIcon, ShareIcon, MapPinIcon, ChevronDownIcon, CheckIcon,
  UserCircleIcon, NewspaperIcon, ExclamationTriangleIcon, LightBulbIcon,
  BuildingLibraryIcon, ChatBubbleLeftRightIcon, CheckBadgeIcon, UserGroupIcon,
  MapIcon, CalendarDaysIcon,
} from '@heroicons/react/24/outline';
import ShareModal from '@/components/ui/ShareModal';

const icons = [UserCircleIcon, NewspaperIcon, ExclamationTriangleIcon, LightBulbIcon,
  BuildingLibraryIcon, ChatBubbleLeftRightIcon, CheckBadgeIcon, UserGroupIcon, MapIcon, CalendarDaysIcon];

function Prompt({ text, task, place }) {
  const [status, setStatus] = useState('');
  const area = place ? `${text.area} «${place}».` : text.ask;
  const prompt = [area, task, text.rules].join('\n\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-stone-700 sm:text-base">{task}</p>
      <button type="button" onClick={copy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#164946] px-5 py-3 font-semibold text-white hover:bg-[#103734] sm:w-auto">
        {status === 'copied' ? <CheckIcon className="h-5 w-5" /> : <ClipboardDocumentIcon className="h-5 w-5" />}
        {text.copy}
      </button>
      <p role="status" className="text-sm font-semibold text-[#164946] empty:hidden">{text[status]}</p>
      {status === 'manual' && <textarea readOnly aria-label={text.copy} onFocus={event => event.target.select()} className="h-48 w-full rounded-lg border p-3" value={prompt} />}
      <details className="text-sm text-stone-600">
        <summary className="cursor-pointer py-1 underline underline-offset-4">{text.preview}</summary>
        <p className="mt-2 whitespace-pre-line rounded-xl bg-ivory p-4 [overflow-wrap:anywhere]">{prompt}</p>
      </details>
    </div>
  );
}

export default function Guide({ text, initialPlace, title, back, url }) {
  const [value, setValue] = useState(initialPlace);
  const [sharing, setSharing] = useState(false);
  const place = value.trim();
  const [first, ...tasks] = text.tasks;

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, text: title, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    setSharing(true);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-14 pt-2 sm:px-8 sm:pt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-blue-700">
        <Link className="py-3 hover:underline" href="/contribute">← {back}</Link>
        <button type="button" onClick={share} className="inline-flex items-center gap-2 py-3 hover:underline"><ShareIcon className="h-5 w-5" />{text.share}</button>
      </div>
      <div className="overflow-hidden rounded-3xl border border-brand-border bg-white">
        <header className="bg-[#f8e9d3] bg-[url('/images/ai-town.svg')] bg-[length:auto_6rem] bg-right-bottom bg-no-repeat px-5 pb-24 pt-5 sm:bg-[length:auto_11rem] sm:px-9 sm:pb-40 sm:pt-9 lg:bg-[length:46%_auto] lg:py-12 lg:pr-[45%]">
          <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight text-[#163f40] sm:text-4xl">{title}</h1>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-stone-800 sm:text-base">{text.intro}</p>
        </header>
        <section className="p-5 sm:p-9">
          <label htmlFor="guide-place" className="mb-2 block text-sm font-semibold">{text.place}</label>
          <div className="relative mb-6">
            <MapPinIcon className="absolute left-3 top-3.5 h-5 w-5 text-copper" />
            <input id="guide-place" value={value} onChange={event => setValue(event.target.value)} maxLength={80}
              placeholder={text.example} className="min-h-12 w-full rounded-xl border border-stone-300 bg-ivory pl-10 pr-3 text-base" />
          </div>
          <h2 className="mb-2 text-xl font-semibold sm:text-2xl">{first[0]}</h2>
          <Prompt key={place} text={text} task={first[1]} place={place} />
        </section>
      </div>
      <p className="my-5 border-l-4 border-copper pl-4 text-sm leading-relaxed text-stone-700">{text.safety}</p>
      <h2 className="mb-4 mt-9 text-2xl font-semibold">{text.more}</h2>
      <div className="divide-y divide-stone-200 rounded-2xl border border-brand-border bg-white">
        {tasks.map(([label, task], index) => {
          const Icon = icons[index];
          return (
            <details className="group" key={label}>
              <summary className="flex cursor-pointer list-none items-center gap-3 p-4 font-semibold hover:text-copper sm:px-6 [&::-webkit-details-marker]:hidden">
                <Icon className="h-6 w-6 shrink-0 text-copper" />{label}
                <ChevronDownIcon className="ml-auto h-5 w-5 shrink-0 group-open:rotate-180" />
              </summary>
              <div className="px-4 pb-6 sm:pl-[60px] sm:pr-8">
                <Prompt key={place} text={text} task={task} place={place} />
              </div>
            </details>
          );
        })}
      </div>
      <nav className="mt-6 flex flex-wrap justify-center gap-x-6 text-sm font-semibold text-blue-700">
        <Link className="py-3 hover:underline" href="/register">{text.account}</Link>
        <Link className="py-3 hover:underline" href="/profile">{text.profile}</Link>
        <Link className="py-3 hover:underline" href="/civic-questions">{text.questions}</Link>
      </nav>
      {sharing && <ShareModal url={url} title={title} shareText={title} onClose={() => setSharing(false)} />}
    </div>
  );
}
