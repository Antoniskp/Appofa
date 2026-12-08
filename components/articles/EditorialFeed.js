import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { EditorialHeadline, EditorialLead, EditorialStoryCard } from './EditorialStories';

export const editorialGrid = 'grid grid-cols-1 gap-5 sm:grid-cols-6 lg:gap-6';

export function EditorialFeedHeader({ title, children, action }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b-[3px] border-copper pb-4">
      <div>
        <h1 className="break-words font-serif text-5xl font-bold leading-none tracking-tight text-charcoal sm:text-6xl">{title}</h1>
        {children && <p className="mt-2 max-w-prose text-sm text-gray-600">{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function EditorialFeedToolbar({ categories, category, categoryHref, query, onSearch }) {
  const t = useTranslations('articles');
  const tSearch = useTranslations('siteSearch');
  const [previousQuery, setPreviousQuery] = useState(query);
  const [draft, setDraft] = useState(query);
  const categoryMenu = useRef(null);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    setDraft(query);
  }

  useEffect(() => {
    function dismissOnOutsidePointer(event) {
      const menu = categoryMenu.current;
      if (menu?.open && !menu.contains(event.target)) menu.open = false;
    }

    document.addEventListener('pointerdown', dismissOnOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', dismissOnOutsidePointer, true);
  }, []);

  const selected = categories.find(({ value }) => value === category);
  const sections = [{ value: '', label: t('all_categories') }, ...categories];
  if (category && !selected) sections.push({ value: category, label: category });

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-brand-border py-2">
      {sections.length > 1 && (
        <details
          ref={categoryMenu}
          className="group relative z-10"
          onBlur={({ currentTarget, relatedTarget }) => {
            // A touch on a link can blur the summary without moving focus before the click.
            if (relatedTarget && !currentTarget.contains(relatedTarget)) currentTarget.open = false;
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary').focus();
            }
          }}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm pr-1 text-sm font-semibold text-charcoal hover:text-blue-700 [&::-webkit-details-marker]:hidden">
            <span className="max-w-[70vw] truncate sm:max-w-60">{selected?.label || category || t('all_categories')}</span>
            <ChevronDownIcon className="h-4 w-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <nav aria-label={t('all_categories')} className="absolute left-0 top-full grid max-h-[60vh] w-[min(34rem,calc(100vw-2rem))] overflow-auto rounded-md border border-brand-border bg-white p-2 shadow-lg sm:grid-cols-2">
            {sections.map(({ value, label }) => (
              <Link
                key={value}
                href={categoryHref(value)}
                scroll={false}
                aria-current={category === value ? 'page' : undefined}
                onClick={event => {
                  const details = event.currentTarget.closest('details');
                  details.open = false;
                  details.querySelector('summary').focus();
                }}
                className={`flex min-h-11 items-center rounded px-3 py-2 text-sm hover:bg-blue-50 hover:text-blue-700 ${category === value ? 'bg-blue-50 font-semibold text-blue-700' : 'text-charcoal'}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        </details>
      )}
      <form
        role="search"
        className="relative w-full sm:ml-auto sm:w-72"
        onSubmit={event => {
          event.preventDefault();
          setDraft(draft.trim());
          onSearch(draft.trim());
        }}
      >
        <button type="submit" aria-label={tSearch('submit')} className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-l-full text-gray-600 hover:text-blue-700">
          <MagnifyingGlassIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <input
          type="search"
          name="search"
          aria-label={t('feed_search')}
          placeholder={t('feed_search')}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          className="h-11 w-full rounded-full border border-brand-border bg-white pl-11 pr-11 text-sm text-charcoal placeholder:text-gray-600 focus:border-blue-700 [&::-webkit-search-cancel-button]:hidden"
        />
        {(draft || query) && (
          <button
            type="button"
            aria-label={t('clear_search')}
            onClick={event => {
              event.currentTarget.form.elements.namedItem('search').focus();
              setDraft('');
              onSearch('');
            }}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-full text-gray-600 hover:text-blue-700"
          >
            <XMarkIcon aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}

export function EditorialCardGrid({ articles, heading, label }) {
  const balanceTablet = articles.length > 1 && articles.length % 2 === 1;
  const balanceDesktop = articles.length > 1 && articles.length % 3 === 1;

  return (
    <ul className={editorialGrid} aria-label={label}>
      {articles.map((article, index) => {
        const remaining = articles.length - index;
        const tablet = balanceTablet && remaining <= 3 ? 'sm:col-span-2' : 'sm:col-span-3';
        const desktop = (balanceDesktop && remaining <= 4) || articles.length === 2 ? 'lg:col-span-3' : 'lg:col-span-2';
        return (
          <li key={article.id} className={`min-w-0 ${tablet} ${desktop}`}>
            <EditorialStoryCard article={article} heading={heading} />
          </li>
        );
      })}
    </ul>
  );
}

export function EditorialFrontPage({ articles, moreLabel }) {
  const [lead, second, ...remaining] = articles;
  // Keep the remaining stories together when there would be just one grid card.
  const sidebarCount = remaining.length <= 2 ? remaining.length : 1;
  const sidebar = remaining.slice(0, sidebarCount);
  const more = remaining.slice(sidebarCount);

  return (
    <>
      <div className={second ? 'grid items-start gap-6 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-8' : 'max-w-3xl'}>
        <EditorialLead article={lead} zoomCover showMedia={lead.type === 'news'} />
        {second && (
          <div className="min-w-0 border-t-2 border-charcoal pt-3 md:border-l md:border-t-0 md:border-brand-border md:pl-6 md:pt-0">
            <EditorialStoryCard article={second} heading="h2" />
            {sidebar.length > 0 && (
              <ul className="mt-3 divide-y divide-brand-border">
                {sidebar.map(article => (
                  <li key={article.id}>
                    <EditorialHeadline article={article} heading="h2" showPhoto showMedia={article.type === 'news'} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {more.length > 0 && (
        <section className="mt-8 border-t-2 border-charcoal pt-4">
          <h2 className="mb-3 font-serif text-2xl font-bold leading-tight text-charcoal">{moreLabel}</h2>
          <EditorialCardGrid articles={more} />
        </section>
      )}
    </>
  );
}
