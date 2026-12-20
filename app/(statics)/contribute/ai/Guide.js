'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import communityImage from '@/public/images/ai-community.png';
import { useLocale, useTranslations } from 'next-intl';
import {
  ClipboardDocumentIcon, ShareIcon, MapPinIcon, ChevronDownIcon, CheckIcon,
  UserCircleIcon, NewspaperIcon, ExclamationTriangleIcon, LightBulbIcon,
  BuildingLibraryIcon, ChatBubbleLeftRightIcon, CheckBadgeIcon, UserGroupIcon,
  BookOpenIcon, FlagIcon, BugAntIcon, CodeBracketIcon,
} from '@heroicons/react/24/outline';
import ShareModal from '@/components/ui/ShareModal';

const icons = [UserCircleIcon, NewspaperIcon, ExclamationTriangleIcon, LightBulbIcon];
const nationalIcons = [CheckBadgeIcon, FlagIcon, UserGroupIcon, BookOpenIcon];

const appIcons = [BugAntIcon, LightBulbIcon];
const repo = 'https://github.com/Antoniskp/Appofa';
const setupLinks = ['/register', '/profile', '/become-moderator', '/moderator'];
const work = [
  { key: 'people', icon: UserGroupIcon, href: '/admin/persons' },
  { key: 'council', icon: BuildingLibraryIcon, href: '/civic-questions', local: true },
  { key: 'parliament', icon: ChatBubbleLeftRightIcon, href: '/civic-questions' },
  { key: 'analysis', icon: NewspaperIcon, href: '/editor' },
  { key: 'poll', icon: CheckBadgeIcon, href: '/polls' },
  { key: 'issues', icon: LightBulbIcon, href: '/suggestions', local: true },
  { key: 'representatives', icon: UserCircleIcon, href: '/candidates', local: true },
  { key: 'location', icon: MapPinIcon, href: '/locations', local: true },
  { key: 'law', icon: BookOpenIcon, href: 'https://github.com/Antoniskp/Appofasistis' },
  { key: 'github', icon: CodeBracketIcon, href: repo },
];

function Prompt({ text, task, place, rules = text.rules }) {
  const [status, setStatus] = useState('');
  const area = place ? `${text.area} «${place}».` : text.ask;
  const prompt = [place !== undefined && area, task, rules].filter(Boolean).join('\n\n');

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

function PublishingPrompt({ id, icon: Icon, text, title, notice, task, rules }) {
  return (
    <section id={id} className="mb-5 scroll-mt-24 rounded-2xl border border-brand-border bg-white p-5 sm:p-7">
      <h2 className="mb-2 flex items-center gap-3 text-xl font-semibold sm:text-2xl">
        <Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-copper" />
        {title}
      </h2>
      <p className="mb-3 text-sm font-medium text-[#164946]">{notice}</p>
      <Prompt text={text} task={task} rules={rules.join('\n\n')} />
    </section>
  );
}

function TaskList({ tasks, symbols, text, place, rules }) {
  return (
    <div className="divide-y divide-stone-200 rounded-2xl border border-brand-border bg-white">
      {tasks.map(([label, task, action, destination], index) => {
        const Icon = destination?.icon ?? symbols[index];
        const area = destination && !destination.local ? undefined : place;
        return (
          <details className="group" key={label}>
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 font-semibold hover:text-copper sm:px-6 [&::-webkit-details-marker]:hidden">
              <Icon className="h-6 w-6 shrink-0 text-copper" />{label}
              <ChevronDownIcon className="ml-auto h-5 w-5 shrink-0 group-open:rotate-180" />
            </summary>
            <div className="px-4 pb-6 sm:pl-[60px] sm:pr-8">
              <Prompt key={area} text={text} task={task} place={area} rules={rules} />
              {destination && (
                <Link href={destination.href} prefetch={false} className="mt-2 inline-block py-2 font-semibold text-blue-700 hover:underline">
                  {action} →
                </Link>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}

export default function Guide({ text, initialPlace, title, back, url }) {
  const articles = useTranslations('articles');
  const locale = useLocale();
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
        <header className="grid items-center bg-[#f8e9d3] md:grid-cols-[57%_1fr]">
          <Image unoptimized loading="eager" src={communityImage} alt="" className="h-auto w-full" />
          <div className="p-5 md:p-7">
            <h1 className={locale === 'el' ? 'sr-only' : 'mb-3 text-2xl font-semibold leading-tight text-[#163f40]'}>{title}</h1>
            <p className="text-pretty text-sm leading-relaxed text-stone-800 sm:text-base">{text.intro}</p>
          </div>
        </header>
        <section className="p-5 sm:p-9">
          <h2 className="mb-3 text-xl font-semibold text-[#163f40]">{text.setupTitle}</h2>
          <ol className="grid gap-3 sm:grid-cols-2">
            {text.setup.map(([label, detail], index) => (
              <li key={label} className="rounded-xl border border-brand-border p-4 text-sm">
                <Link href={setupLinks[index]} prefetch={false} className="font-semibold text-blue-700 hover:underline">
                  {index + 1}. {label} →
                </Link>
                <p className="mt-1 leading-relaxed text-stone-700">{detail}</p>
              </li>
            ))}
          </ol>
          <p className="my-4 text-sm leading-relaxed">{text.permissions} <Link href="/feedback" className="font-semibold text-blue-700 hover:underline">{text.feedback} →</Link></p>
          <p className="mb-4 font-medium">{text.start}</p>
          <details className="group mb-6 rounded-xl border border-[#c2d7d2] bg-[#f0f7f5] p-4 text-sm leading-relaxed">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-[#163f40] sm:text-base [&::-webkit-details-marker]:hidden">
              <span>
                <span className="block">{text.how}</span>
                <span className="mt-1 block text-sm font-normal text-stone-700">{text.browser}</span>
              </span>
              <ChevronDownIcon aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
            </summary>
            <ol className="my-4 list-decimal space-y-3 pl-5 marker:font-semibold marker:text-[#164946]">
              {text.steps.map(([heading, body]) => (
                <li key={heading}><strong>{heading}</strong><p>{body}</p></li>
              ))}
            </ol>
            <div className="border-t border-[#c2d7d2] pt-4">
              <Prompt text={text} task={text.browserTask} rules="" />
            </div>
          </details>
          <label htmlFor="guide-place" className="mb-2 block text-sm font-semibold">{text.place}</label>
          <div className="relative mb-6">
            <MapPinIcon className="absolute left-3 top-3.5 h-5 w-5 text-copper" />
            <input id="guide-place" value={value} onChange={event => setValue(event.target.value)} maxLength={80}
              placeholder={text.example} className="min-h-12 w-full rounded-xl border border-stone-300 bg-ivory pl-10 pr-3 text-base" />
          </div>
          <h2 className="mb-3 text-xl font-semibold sm:text-2xl">{text.workTitle}</h2>
          <TaskList tasks={work.map(item => [...text.work[item.key], item])}
            text={text} place={place} rules={text.workRules + '\n\n' + text.rules} />
          <h2 className="mb-2 mt-7 text-xl font-semibold sm:text-2xl">{first[0]}</h2>
          <Prompt key={place} text={text} task={first[1]} place={place} />
        </section>
      </div>
      <p className="my-5 border-l-4 border-copper pl-4 text-sm leading-relaxed text-stone-700">{text.safety}</p>
      <PublishingPrompt id="daily-news" icon={NewspaperIcon} text={text} title={text.dailyTitle}
        notice={text.dailyNotice} task={text.dailyTask} rules={text.dailyRules} />
      <PublishingPrompt id="parliament-update" icon={BuildingLibraryIcon} text={text} title={text.parliamentTitle}
        notice={text.parliamentNotice} task={text.parliamentTask} rules={text.parliamentRules} />
      <a href="#app" className="text-sm font-semibold text-blue-700 hover:underline">{text.appTitle} · GitHub ↓</a>
      <h2 className="mb-4 mt-9 text-2xl font-semibold">{text.more}</h2>
      <TaskList tasks={tasks} symbols={icons} text={text} place={place} />
      <h2 className="mb-4 mt-9 text-2xl font-semibold">{text.national}</h2>
      <TaskList tasks={text.nationalTasks} symbols={nationalIcons} text={text} />
      <aside className="my-7 space-y-3 rounded-2xl bg-[#f8e9d3] p-5 sm:p-7">
        <h2 className="text-xl font-semibold text-[#163f40]">{articles('voice_title')}</h2>
        <p>{text.voice}</p>
        <p>{articles('voice_help')}</p>
        <Link className="inline-block py-2 font-semibold text-blue-700 hover:underline" href="/my-news?create=1">{text.write} →</Link>
      </aside>
      <section id="app" className="scroll-mt-24">
        <h2 className="mb-4 text-2xl font-semibold">{text.appTitle}</h2>
        <p className="mb-4 max-w-3xl leading-relaxed text-stone-700">{text.owner}</p>
        <TaskList tasks={text.appTasks} symbols={appIcons} text={text} rules={text.appRules} />
        <div className="mt-3 flex flex-wrap gap-x-5 text-sm font-semibold text-blue-700">
          <Link className="py-3 hover:underline" href="/feedback">{text.feedback} →</Link>
          <a className="py-3 hover:underline" href={repo}>GitHub</a>
          <a className="py-3 hover:underline" href={repo + '/issues'}>GitHub Issues</a>
          <a className="py-3 hover:underline" href={repo + '/blob/main/CONTRIBUTING.md'}>{text.contributing}</a>
        </div>
        <a className="text-sm underline underline-offset-4" href={repo + '/security/advisories/new'}>{text.security}</a>
      </section>
      <nav className="mt-6 flex flex-wrap justify-center gap-x-6 text-sm font-semibold text-blue-700">
        <Link className="py-3 hover:underline" href="/register">{text.account}</Link>
        <Link className="py-3 hover:underline" href="/profile">{text.profile}</Link>
        <Link className="py-3 hover:underline" href="/civic-questions">{text.questions}</Link>
      </nav>
      {sharing && <ShareModal url={url} title={title} shareText={title} onClose={() => setSharing(false)} />}
    </div>
  );
}
