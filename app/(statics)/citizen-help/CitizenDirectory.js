'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRightIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import SectionNavigation from '@/components/layout/SectionNavigation';
import { normalizeGreek } from '@/lib/normalizeGreek';

const shortcuts = [
  ['Επιδόματα', '/citizen-help/benefits'],
  ['Εργασία', '/citizen-help/job-search'],
  ['Φορολογία', '/taxation-guide'],
  ['Ενοίκιο', '/rental-guide'],
];

function GuideCard({ page }) {
  return (
    <Link href={page.href} className="group flex items-start gap-3 rounded-xl border border-brand-border bg-white p-4 transition-colors hover:border-copper focus-visible:border-copper sm:p-5">
      <span className="shrink-0 rounded-lg bg-ivory p-2 text-blue-600 group-hover:bg-sand">{page.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug group-hover:text-blue-600">{page.label}</span>
        <span className="mt-1 block text-sm leading-relaxed text-gray-600">{page.description}</span>
      </span>
      <ArrowUpRightIcon aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-copper" />
    </Link>
  );
}

export default function CitizenDirectory({ categories }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  const terms = normalizeGreek(query).split(/\s+/).filter(Boolean);
  const matches = categories.map(({ pages, title, id }, index) => ({
    id, title, legacyId: 'reading-section-' + (index + 1),
    pages: pages.filter(page => {
      const text = normalizeGreek([title, page.label, page.description, page.keywords].join(' '));
      return terms.every(term => text.includes(term));
    }),
  })).filter(group => group.pages.length);
  const total = matches.reduce((sum, group) => sum + group.pages.length, 0);

  function clearSearch() {
    setQuery('');
    input.current.focus();
  }

  return (
    <div className="app-container min-h-screen pb-16">
      <header className="relative mb-6 border-b border-brand-border py-6 sm:mb-9 sm:py-10">
        <div className="relative z-10 lg:w-3/5">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Βοήθεια Πολίτη</h1>
          <div role="search" className="mt-4 sm:mt-6">
            <label htmlFor="guide-search" className="sr-only">Αναζήτηση οδηγών και υπηρεσιών</label>
            <div className="relative">
              <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-copper" />
              <input ref={input} type="search" id="guide-search" value={query} onChange={event => setQuery(event.target.value)}
                placeholder="π.χ. επίδομα, ΚΕΠ, ενοίκιο"
                className="min-h-14 w-full rounded-xl border border-blue-300 bg-white px-12 text-base shadow-sm placeholder:text-gray-500 focus:border-copper [&::-webkit-search-cancel-button]:hidden" />
              {query && (
                <button type="button" aria-label="Καθαρισμός αναζήτησης" onClick={clearSearch}
                  className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full hover:bg-ivory">
                  <XMarkIcon aria-hidden="true" className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
          <nav aria-label="Γρήγορη πρόσβαση" className="mt-3 grid grid-cols-2 gap-1.5 min-[380px]:flex min-[380px]:flex-wrap sm:gap-2">
            {shortcuts.map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center justify-center rounded-full border border-brand-border bg-white px-2 text-sm font-medium text-blue-700 hover:border-copper hover:bg-sand sm:px-3">{label}</Link>
            ))}
          </nav>
        </div>
        <div aria-hidden="true" className="absolute inset-y-4 right-0 hidden w-[36%] bg-[url('/images/citizen-help.svg')] bg-contain bg-right bg-no-repeat lg:block" />
      </header>

      <p role="status" className={terms.length ? 'mb-4 text-sm font-semibold text-blue-700' : 'sr-only'}>
        {total === 1 ? '1 αποτέλεσμα' : total + ' αποτελέσματα'}
      </p>
      {total ? (
        <div className="grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
          <SectionNavigation label="Κατηγορίες" items={matches.map(({ id, title, pages }) => ({ id, label: title, count: pages.length }))} />
          <div className="min-w-0 space-y-8">
            {matches.map(({ title, pages, id, legacyId }) => (
              <section key={id} id={id} aria-labelledby={id + '-title'} className="relative scroll-mt-14">
                <span id={legacyId} className="absolute top-0 scroll-mt-14" aria-hidden="true" />
                <h2 id={id + '-title'} className="mb-3 text-lg font-semibold sm:text-xl">{title}</h2>
                <div className={pages.length === 3
                  ? 'grid gap-3 sm:grid-cols-2 sm:[&>*:last-child]:col-span-2 xl:grid-cols-3 xl:[&>*:last-child]:col-span-1'
                  : 'grid gap-3 sm:grid-cols-2 sm:[&>*:only-child]:col-span-2'}>
                  {pages.map(page => <GuideCard key={page.href} page={page} />)}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-brand-border bg-white p-6 text-center">
          <h2 className="text-xl font-semibold">Δεν βρέθηκε οδηγός</h2>
          <p className="my-3 text-gray-600">Δοκιμάστε άλλη λέξη ή δείτε όλες τις κατηγορίες.</p>
          <button type="button" className="btn-secondary" onClick={clearSearch}>Όλοι οι οδηγοί</button>
        </div>
      )}
    </div>
  );
}
