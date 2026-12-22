'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowUpRightIcon, BookOpenIcon, ChatBubbleLeftRightIcon, ChevronDownIcon,
  CodeBracketIcon, LifebuoyIcon, MagnifyingGlassIcon,
  RocketLaunchIcon, ShieldCheckIcon, UserGroupIcon, XMarkIcon,
} from '@heroicons/react/24/outline';
import { normalizeGreek } from '@/lib/normalizeGreek';

const sections = [
  {
    id: 'start', Icon: RocketLaunchIcon, legacy: [5],
    pages: [
      ['instructions', '/instructions'], ['install', '/platform/install-app'], ['faq', '/faq'],
    ],
  },
  {
    id: 'participate', Icon: ChatBubbleLeftRightIcon,
    pages: [
      ['voting', '/platform/participation'], ['ideas', '/suggestions'], ['badges', '/platform/badges'],
    ],
  },
  {
    id: 'discover', Icon: BookOpenIcon, legacy: [1],
    pages: [
      ['features', '/platform/features'], ['modules', '/platform/modules'], ['flows', '/platform/flows'],
      ['roles', '/platform/roles'], ['objects', '/platform/objects'], ['map', '/map'],
    ],
  },
  {
    id: 'team', Icon: UserGroupIcon, legacy: [4],
    pages: [
      ['invitations', '/invitations'], ['contribute', '/contribute'], ['moderate', '/become-moderator'], ['report', '/reporters'],
    ],
  },
  {
    id: 'trust', Icon: ShieldCheckIcon, legacy: [2, 3],
    pages: [
      ['about', '/about'], ['mission', '/mission'], ['directDemocracy', '/amesi-dimokratia'],
      ['transparency', '/transparency'],
      ['responsibilities', '/platform/responsibilities'], ['security', '/platform/security'], ['cost', '/platform/cost'],
    ],
  },
  {
    id: 'developers', Icon: CodeBracketIcon,
    pages: [
      ['technology', '/platform/technology'], ['github', '/github-files'], ['releases', '/platform/production-rules'],
    ],
  },
  {
    id: 'help', Icon: LifebuoyIcon, legacy: [6],
    pages: [
      ['rules', '/rules'], ['privacy', '/privacy'], ['terms', '/terms'], ['contact', '/contact'],
    ],
  },
];

function DirectorySection({ section, searching }) {
  const { id, Icon, title, pages, legacy = [] } = section;
  const [expanded, setExpanded] = useState(id === 'start');
  const open = expanded || searching;

  useEffect(() => {
    function revealTarget() {
      if (document.getElementById(id)?.contains(document.querySelector(':target'))) {
        setExpanded(true);
      }
    }
    revealTarget();
    window.addEventListener('hashchange', revealTarget);
    return () => window.removeEventListener('hashchange', revealTarget);
  }, [id]);

  const heading = (
    <>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-copper" />
      {title}
    </>
  );

  return (
    <section id={id} aria-labelledby={id + '-title'} className="relative scroll-mt-14 border-b border-brand-border last:border-0 lg:border-0">
      {legacy.map(number => (
        <span key={number} id={'reading-section-' + number} className="absolute top-0 scroll-mt-14" aria-hidden="true" />
      ))}
      <h2 id={id + '-title'} className="text-base font-semibold sm:text-lg lg:mb-3 lg:text-xl">
        <span className={`${searching ? 'flex' : 'hidden'} items-center gap-2.5 py-3 lg:flex lg:py-0`}>{heading}</span>
        {!searching && (
          <button type="button" className="flex min-h-14 w-full items-center gap-2.5 py-3 text-left lg:hidden"
            aria-expanded={open} aria-controls={id + '-pages'} onClick={() => setExpanded(!expanded)}>
            {heading}
            <ChevronDownIcon aria-hidden="true" className={`ml-auto h-4 w-4 shrink-0 text-copper ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </h2>
      <div id={id + '-pages'} className={`${open ? 'grid' : 'hidden'} gap-2 pb-4 sm:grid-cols-2 lg:grid lg:gap-3 lg:pb-0 ${pages.length % 3 === 0 ? 'md:grid-cols-3' : ''}`}>
        {pages.map(({ href, label, description }) => (
          <Link key={href} href={href} className="group flex items-start justify-between gap-2 rounded-xl border border-brand-border bg-white px-4 py-3 transition-colors hover:border-copper focus-visible:border-copper lg:p-4">
            <span>
              <span className="block font-semibold leading-snug group-hover:text-blue-600">{label}</span>
              <span className="mt-1 block text-sm leading-relaxed text-gray-600">{description}</span>
            </span>
            <ArrowUpRightIcon aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-copper" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function SectionIndex({ matches, label }) {
  const [active, setActive] = useState(matches[0].id);
  useEffect(() => {
    const targets = matches.map(({ id }) => document.getElementById(id));
    function updateActive() {
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      const current = atEnd ? targets.at(-1) : targets.findLast(target => target.getBoundingClientRect().top <= 100);
      setActive((current || targets[0]).id);
    }
    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive);
    return () => {
      window.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', updateActive);
    };
  }, [matches]);

  return (
    <nav aria-label={label} className="mt-6 hidden lg:block">
      <p className="mb-2 px-3 text-sm font-semibold text-gray-600">{label}</p>
      {matches.map(({ id, title, Icon }) => (
        <a key={id} href={'#' + id} aria-current={active === id ? 'location' : undefined}
          className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm leading-snug hover:bg-white aria-[current=location]:bg-sand aria-[current=location]:font-semibold aria-[current=location]:text-blue-700">
          <Icon className="h-5 w-5 shrink-0 text-copper" aria-hidden="true" />{title}
        </a>
      ))}
    </nav>
  );
}

export default function PlatformDirectory() {
  const t = useTranslations('platformGuide');
  const [query, setQuery] = useState('');
  const input = useRef(null);
  const directory = useRef(null);
  const terms = normalizeGreek(query.trim()).split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const matches = sections.map(section => {
    const title = t(`sections.${section.id}`);
    const pages = section.pages.map(([key, href]) => ({
      href, label: t(`pages.${key}.title`), description: t(`pages.${key}.description`),
    })).filter(({ label, description }) => {
      const text = normalizeGreek([title, label, description].join(' '));
      return terms.every(term => text.includes(term));
    });
    return { ...section, title, pages };
  }).filter(section => section.pages.length);
  const total = matches.reduce((count, section) => count + section.pages.length, 0);

  function updateSearch(value) {
    // The sticky search may be several sections below the first match.
    if (directory.current.getBoundingClientRect().top < 0) {
      directory.current.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
    setQuery(value);
  }

  function clearSearch() {
    updateSearch('');
    input.current.focus();
  }

  return (
    <div ref={directory} className="mt-5 grid scroll-mt-14 items-start gap-2 lg:mt-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
      <div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1">
        <div className="relative">
          <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-copper" />
          <input ref={input} type="search" aria-label={t('search')} placeholder={t('search')} value={query}
            onChange={event => updateSearch(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-brand-border bg-white pl-10 pr-10 placeholder:text-gray-600 focus:border-copper lg:text-sm [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" aria-label={t('clear')} onClick={clearSearch} className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full hover:bg-ivory">
              <XMarkIcon aria-hidden="true" className="h-5 w-5" />
            </button>
          )}
        </div>
        <p role="status" className={searching ? 'mt-3 text-sm text-blue-700' : 'sr-only'}>
          {searching && t('results', { count: total })}
        </p>
        {total > 0 && <SectionIndex matches={matches} label={t('sectionsLabel')} />}
      </div>
      {total ? (
        <div className="min-w-0 lg:space-y-9">
          {matches.map(section => <DirectorySection key={section.id} section={section} searching={searching} />)}
        </div>
      ) : (
        <div className="rounded-2xl border border-brand-border bg-white p-6 text-center">
          <h2 className="text-xl font-semibold">{t('empty')}</h2>
          <button type="button" onClick={clearSearch} className="btn-secondary mt-4">{t('showAll')}</button>
        </div>
      )}
    </div>
  );
}
