'use client';

import { useEffect, useRef, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import Form from 'next/form';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import LocationSelector from '@/components/ui/LocationSelector';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';
import { authAPI, organizationAPI, locationAPI, articleAPI, civicQuestionAPI, pollAPI, suggestionAPI } from '@/lib/api';
import { metaDescription, toPlainText, truncateText } from '@/lib/utils/editorialPreview';
import { buildQueryEndpoint } from '@/lib/utils/queryString';
import { idSlug } from '@/lib/utils/slugify';

const MAX_QUERY_LENGTH = 120;
const PREVIEW_SIZE = 5;
const PAGE_SIZE = 12;

function articleSource(type, route) {
  return {
    fetch: async (params) => (await articleAPI.getAll({ ...params, type, status: 'published' })).data,
    route,
    preview: metaDescription,
  };
}

const sources = {
  people: {
    async fetch({ locationId, ...params }, countryCode) {
      const query = { ...params, countryCode };
      if (locationId) query.location = locationId;
      const { data } = await authAPI.getDirectory(query);
      return { data: data.profiles, pagination: data };
    },
    href: person => person.href,
    preview: person => person.bio,
  },
  parties: {
    async fetch(params, countryCode) {
      const result = await organizationAPI.getAll({ ...params, countryCode, type: 'party', publicOnly: true });
      return { data: result.organizations, pagination: result.pagination };
    },
    href: party => '/organizations/' + encodeURIComponent(party.slug),
    preview: party => party.description,
  },
  locations: {
    async fetch({ search, locationId, page, limit }) {
      const { locations, pagination } = await locationAPI.getAll({
        view: 'picker',
        search,
        parent_id: locationId ?? undefined,
        limit,
        offset: (page - 1) * limit,
      });
      return { data: locations, pagination: { totalPages: Math.ceil(pagination.total / limit) } };
    },
    href: place => '/locations/' + encodeURIComponent(place.slug || place.id),
    preview: place => [place.name_local !== place.name && place.name_local, place.parent?.name].filter(Boolean).join(' · '),
  },
  news: articleSource('news', '/news'),
  articles: articleSource('articles', '/articles'),
  analyses: articleSource('analysis', '/articles'),
  videos: articleSource('video', '/videos'),
  polls: {
    fetch: (params) => pollAPI.getAll({ ...params, visibility: 'public', includeClosed: true }),
    route: '/polls',
    preview: (poll) => poll.description,
  },
  suggestions: {
    fetch: (params) => suggestionAPI.getAll({
      ...params,
      publicOnly: true,
      locationScope: params.locationId ? 'tree' : undefined,
    }),
    route: '/suggestions',
    preview: (suggestion) => suggestion.body,
    numericId: true,
  },
  civicQuestions: {
    fetch: (params, countryCode) => civicQuestionAPI.getAll({
      countryCode,
      ...params,
      publicOnly: true,
      locationScope: params.locationId ? 'tree' : undefined,
    }),
    route: '/civic-questions',
    preview: (question) => question.simplified || question.officialTitle,
    numericId: true,
  },
};

function positiveInteger(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return number > 0 && number <= 2147483647 ? number : null;
}

function resultsUrl({ query, type, locationId }, page = 1) {
  return buildQueryEndpoint('/search', {
    q: query,
    type: type || undefined,
    locationId,
    page: page > 1 ? page : undefined,
  });
}

async function fetchResults({ query, type, locationId, page, countryCode }) {
  const types = type ? [type] : Object.keys(sources);
  const params = { search: query, locationId, page, limit: type ? PAGE_SIZE : PREVIEW_SIZE };
  const responses = await Promise.allSettled(types.map((key) => sources[key].fetch(params, countryCode)));

  return responses.map((response, index) => {
    const kind = types[index];
    const items = response.value?.articles ?? response.value?.data;
    if (response.status === 'rejected' || !Array.isArray(items)) {
      return { kind, failed: true, items: [], totalPages: 0 };
    }

    return { kind, items, totalPages: response.value.pagination?.totalPages || 0 };
  });
}

function SearchForm({ filters, onEdit, onSubmit }) {
  const t = useTranslations('siteSearch');
  const [pageLocation, setPageLocation] = useState(filters.locationId);
  const locationId = onEdit ? filters.locationId : pageLocation;
  const setLocationId = onEdit ? value => onEdit({ locationId: value }) : setPageLocation;
  const FormElement = onEdit ? 'form' : Form;
  const prefix = onEdit ? 'quick-search' : 'site-search';
  const fieldClass = 'h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-gray-900 focus:border-blue-600 focus:ring-blue-600';

  return (
    <FormElement action="/search" onSubmit={onSubmit} role="search" aria-label={t('title')} className="rounded-xl border border-brand-border bg-white p-4 sm:p-6">
      <label htmlFor={`${prefix}-query`} className="block text-sm font-semibold text-charcoal">{t('queryLabel')}</label>
      <input
        id={`${prefix}-query`}
        type="search"
        name="q"
        className={`mt-2 ${fieldClass}`}
        placeholder={t('placeholder')}
        defaultValue={filters.query}
        onChange={onEdit && (event => onEdit({ query: event.target.value }))}
        maxLength={MAX_QUERY_LENGTH}
        required
      />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${prefix}-type`} className="mb-2 block text-sm font-semibold text-charcoal">{t('contentType')}</label>
          <select id={`${prefix}-type`} name="type" {...(onEdit
            ? { value: filters.type, onChange: event => onEdit({ type: event.target.value }) }
            : { defaultValue: filters.type })} className={fieldClass}>
            <option value="">{t('allTypes')}</option>
            {Object.keys(sources).map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${prefix}-location`} className="mb-2 block text-sm font-semibold text-charcoal">{t('location')}</label>
          <input type="hidden" name="locationId" value={locationId || ''} />
          <div className="flex items-center gap-2">
            <LocationSelector
              id={`${prefix}-location`}
              value={locationId}
              onChange={setLocationId}
              placeholder={t('allLocations')}
              searchOnServer
              allowClear={false}
              className="min-w-0 flex-1"
              labels={{
                search: t('searchLocations'),
                loading: t('loadingLocations'),
                empty: t('noLocations'),
                error: t('locationError'),
                types: {
                  international: t('locationTypes.international'),
                  country: t('locationTypes.country'),
                  prefecture: t('locationTypes.prefecture'),
                  electoral_district: t('locationTypes.electoralDistrict'),
                  municipality: t('locationTypes.municipality'),
                },
              }}
            />
            {locationId && (
              <button type="button" onClick={() => setLocationId(null)} className="min-h-11 rounded px-2 text-sm font-semibold text-blue-700 hover:underline">
                {t('clearLocation')}
              </button>
            )}
          </div>
        </div>
      </div>
      <button type="submit" className="mt-5 min-h-11 rounded-md bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800">
        {t('submit')}
      </button>
    </FormElement>
  );
}

function ResultSection({ group, filters, onBrowse }) {
  const t = useTranslations('siteSearch');
  const source = sources[group.kind];
  const page = filters.page;
  const typeName = t(`types.${group.kind}`);
  const headingId = (onBrowse ? 'quick-search-' : 'search-') + group.kind;
  function browse(label, targetPage = 1, className = 'font-semibold text-blue-700 hover:underline') {
    if (onBrowse) {
      return <button type="button" className={className} onClick={() => onBrowse(group.kind, targetPage)}>{label}</button>;
    }
    return <Link className={className} href={resultsUrl({ ...filters, type: group.kind }, targetPage)}>{label}</Link>;
  }

  return (
    <section aria-labelledby={headingId} className="rounded-xl border border-brand-border bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 px-4 py-3 sm:px-6">
        <h2 id={headingId} className="text-lg font-bold text-charcoal">{typeName}</h2>
        {!filters.type && group.totalPages > 1 && (
          browse(t('viewAll', { type: typeName }), 1, 'rounded text-sm font-semibold text-blue-700 hover:underline')
        )}
      </div>
      {group.items.length === 0 ? (
        <div className="px-4 py-4 text-sm text-gray-600 sm:px-6">
          <p>{t('emptyPage')}</p>
          {browse(t('firstPage'), 1, 'mt-2 inline-block font-semibold text-blue-700 hover:underline')}
        </div>
      ) : (
        <ul className="divide-y divide-gray-100">
          {group.items.map((item) => {
            const href = source.href ? source.href(item) : source.route + '/' + (source.numericId ? item.id : idSlug(item.id, item.title));
            const preview = truncateText(toPlainText(source.preview(item)), 180);

            return (
              <li key={item.id} className="px-4 py-3 sm:px-6">
                <Link href={href} className="break-words font-semibold text-blue-800 hover:underline">
                  {item.title || item.name}
                </Link>
                {preview && <p className="mt-1 break-words text-sm text-gray-600">{preview}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {filters.type && group.items.length > 0 && group.totalPages > 1 && (
        <nav aria-label={t('pages')} className="flex flex-wrap items-center gap-4 border-t border-gray-100 px-4 py-3 text-sm sm:px-6">
          {page > 1 && browse(t('previous'), page - 1)}
          <span>{t('pageNumber', { page, total: group.totalPages })}</span>
          {page < group.totalPages && browse(t('next'), page + 1)}
        </nav>
      )}
    </section>
  );
}

function SearchResults({ filters, onBrowse }) {
  const t = useTranslations('siteSearch');
  const { data, loading, refetch } = useAsyncData(() => fetchResults(filters));

  if (loading) return <p role="status" className="py-4 text-sm text-gray-600">{t('loading')}</p>;

  const failedTypes = data?.filter((group) => group.failed).map((group) => t(`types.${group.kind}`)) || [];
  const groups = data?.filter((group) => group.items.length > 0 || (filters.page > 1 && !group.failed)) || [];

  return (
    <div className="mt-6 space-y-4">
      {(!data || failedTypes.length > 0) && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>{data ? t('partialError', { types: failedTypes.join(', ') }) : t('error')}</p>
          <button type="button" onClick={refetch} className="mt-2 font-semibold underline">{t('retry')}</button>
        </div>
      )}
      {groups.length === 0 && data && failedTypes.length < data.length && (
        <p role="status" className="rounded-lg border border-brand-border bg-white p-4 text-gray-700">{t('noResults', { query: filters.query })}</p>
      )}
      {groups.map((group) => <ResultSection key={group.kind} group={group} filters={filters} onBrowse={onBrowse} />)}
    </div>
  );
}

export function SearchDialog({ onClose }) {
  const t = useTranslations('siteSearch');
  const auth = useTranslations('auth');
  const dialog = useRef(null);
  const countryCode = useDirectoryCountry();
  const [draft, setDraft] = useState({ query: '', type: '', locationId: null, page: 1 });
  const [submitted, setSubmitted] = useState('');
  const query = draft.query.trim();
  const filters = { ...draft, query, countryCode };

  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    panel.querySelector('input[type="search"]').focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (query === submitted) return;
    const timer = setTimeout(() => setSubmitted(query), 400);
    return () => clearTimeout(timer);
  }, [query, submitted]);

  function browse(type, page) {
    setDraft({ ...draft, type, page });
    dialog.current.scrollTop = 0;
    dialog.current.querySelector('select').focus();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="quick-search-title"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget || event.target.closest('a')) dialog.current.close();
      }}
      className="fixed inset-x-0 top-[5dvh] bottom-auto mx-auto my-0 max-h-[90dvh] w-[96vw] max-w-3xl overflow-y-auto overscroll-contain rounded-2xl bg-gray-50 p-0 shadow-2xl backdrop:bg-slate-950/40"
    >
      <div className="px-3 pb-4 sm:px-5">
        <div className="sticky top-0 z-20 flex items-center justify-between bg-gray-50 py-2">
          <h2 id="quick-search-title" className="text-xl font-bold text-charcoal">{t('title')}</h2>
          <button type="button" aria-label={auth('close')} className="rounded-full p-3 hover:bg-gray-200" onClick={() => dialog.current.close()}>
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <SearchForm
          filters={draft}
          onEdit={changes => setDraft({ ...draft, ...changes, page: 1 })}
          onSubmit={event => {
            event.preventDefault();
            setSubmitted(query);
          }}
        />
        <div aria-live="polite">
          {query && query === submitted && (
            <SearchResults key={countryCode + resultsUrl(filters, draft.page)} filters={filters} onBrowse={browse} />
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function SearchPageClient({ params }) {
  const t = useTranslations('siteSearch');
  const query = typeof params.q === 'string' ? params.q.trim().slice(0, MAX_QUERY_LENGTH) : '';
  const type = typeof params.type === 'string' && Object.hasOwn(sources, params.type) ? params.type : '';
  const locationId = positiveInteger(params.locationId);
  const page = type ? positiveInteger(params.page) || 1 : 1;
  const countryCode = useDirectoryCountry();
  const filters = { query, type, locationId, page, countryCode };

  return (
    <div className="app-container py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-5 text-3xl font-bold text-charcoal">{t('title')}</h1>
        <SearchForm key={resultsUrl(filters)} filters={filters} />
        {query && <SearchResults key={countryCode + resultsUrl(filters, page)} filters={filters} />}
      </div>
    </div>
  );
}
