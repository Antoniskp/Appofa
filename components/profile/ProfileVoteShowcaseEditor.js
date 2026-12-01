'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, StarIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import Card from '@/components/ui/Card';
import { VoteHighlightLabel } from './public/ProfileVoteHighlights';

const categories = ['poll', 'dreamTeam', 'party'];
const linkStyle = 'text-sm font-medium text-blue-700 hover:underline disabled:opacity-50';
const iconButton = 'rounded-md p-1.5 text-gray-600 hover:bg-sand hover:text-charcoal focus-visible:outline focus-visible:outline-copper disabled:opacity-30';

function HighlightPicker({ selected, maxEntries, onAdd, saving }) {
  const t = useTranslations('profileVoteHighlights');
  const [kind, setKind] = useState('poll');
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useAsyncData(async () => {
    const response = await authAPI.getProfileVoteShowcase({ kind, page });
    return response.data;
  }, [kind, page]);

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-brand-border bg-ivory p-3 sm:p-4">
      <div className="flex flex-wrap gap-2">
        {categories.map((category) => (
          <button key={category} type="button" aria-pressed={kind === category} onClick={() => {
            setKind(category);
            setPage(1);
          }} className={`rounded-full border px-3 py-1.5 text-sm font-medium ${kind === category ? 'border-charcoal bg-charcoal text-white' : 'border-brand-border bg-white text-charcoal hover:border-copper'}`}>
            {t(`category.${category}`)}
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-600">{t(`help.${kind}`)}</p>
      {loading && <p role="status" className="text-sm text-gray-600">{t('loading')}</p>}
      {!loading && error && <p role="alert" className="text-sm text-red-700">{t('loadError')} <button type="button" onClick={refetch} className={linkStyle}>{t('retry')}</button></p>}
      {!loading && !error && data && (
        <>
          {data.entries.length === 0 && <p className="text-sm text-gray-600">{t('emptyCategory')}</p>}
          <ul className="space-y-2">
            {data.entries.map((entry) => {
              const added = selected.some((item) => item.key === entry.key);
              return (
                <li key={entry.key} className="flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-white p-3">
                  <VoteHighlightLabel entry={entry} />
                  <button
                    type="button"
                    onClick={() => onAdd(entry)}
                    disabled={saving || added || selected.length >= maxEntries}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-brand-border px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:border-copper disabled:opacity-50"
                  >
                    {!added && <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                    {t(added ? 'added' : 'add')}
                  </button>
                </li>
              );
            })}
          </ul>
          {(page > 1 || data.hasNextPage) && (
            <div className="flex justify-between gap-3">
              <button type="button" onClick={() => setPage(page - 1)} disabled={page === 1} className={linkStyle}>{t('previous')}</button>
              <button type="button" onClick={() => setPage(page + 1)} disabled={!data.hasNextPage} className={linkStyle}>{t('next')}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ProfileVoteShowcaseEditor({ user }) {
  const t = useTranslations('profileVoteHighlights');
  const { data, loading, error, refetch, setData } = useAsyncData(async () => {
    const response = await authAPI.getProfileVoteShowcase();
    return response.data;
  }, []);
  const [draft, setDraft] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const entries = draft ?? data?.entries ?? [];
  const dirty = draft && (draft.length !== data?.entries.length || draft.some((entry, index) => entry.key !== data.entries[index]?.key));

  function changeEntries(nextEntries) {
    setDraft(nextEntries);
    setFeedback(null);
  }

  function moveEntry(index, offset) {
    const nextEntries = [...entries];
    const target = index + offset;
    [nextEntries[index], nextEntries[target]] = [nextEntries[target], nextEntries[index]];
    changeEntries(nextEntries);
  }

  async function saveHighlights() {
    setSaving(true);
    setFeedback(null);
    try {
      const response = await authAPI.updateProfileVoteShowcase(entries.map((entry) => entry.key), data.revision);
      setData({ ...data, ...response.data });
      setDraft(null);
      setFeedback('saved');
    } catch (error) {
      setFeedback(error.status === 409 ? 'conflict' : 'saveError');
    } finally {
      setSaving(false);
    }
  }

  function reload() {
    setDraft(null);
    setFeedback(null);
    setPickerOpen(false);
    refetch();
  }

  return (
    <section id="vote-highlights" aria-labelledby="vote-highlights-heading" className="scroll-mt-24">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <StarIcon className="mt-0.5 h-5 w-5 shrink-0 text-copper" aria-hidden="true" />
            <div>
              <h2 id="vote-highlights-heading" className="text-lg font-semibold text-charcoal">{t('title')}</h2>
              <p className="text-sm text-gray-600">{t('editorDescription')}</p>
            </div>
          </div>
          {user.username && <Link href={`/users/${encodeURIComponent(user.username)}`} className={linkStyle}>{t('viewProfile')}</Link>}
        </div>

        {loading && <p role="status" className="mt-4 text-sm text-gray-600">{t('loading')}</p>}
        {!loading && error && <p role="alert" className="mt-4 text-sm text-red-700">{t('loadError')} <button type="button" className={linkStyle} onClick={reload}>{t('retry')}</button></p>}
        {!loading && !error && data && (
          <>
            <p className="mt-4 rounded-lg bg-ivory px-3 py-2 text-sm text-gray-700">{t(`audience.${data.visibility ?? 'registered'}`)}</p>
            {entries.length === 0 && <p className="mt-4 text-sm text-gray-600">{t('emptySelection')}</p>}
            {entries.length > 0 && (
              <ol className="mt-4 space-y-2">
                {entries.map((entry, index) => (
                  <li key={entry.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border p-3 sm:flex-nowrap">
                    <VoteHighlightLabel entry={entry} />
                    <div className="ml-auto flex shrink-0 gap-1">
                      <button type="button" disabled={saving || index === 0} onClick={() => moveEntry(index, -1)} className={iconButton} aria-label={t('moveUp')}><ArrowUpIcon className="h-4 w-4" aria-hidden="true" /></button>
                      <button type="button" disabled={saving || index === entries.length - 1} onClick={() => moveEntry(index, 1)} className={iconButton} aria-label={t('moveDown')}><ArrowDownIcon className="h-4 w-4" aria-hidden="true" /></button>
                      <button type="button" disabled={saving} onClick={() => changeEntries(entries.filter((item) => item.key !== entry.key))} className={iconButton} aria-label={t('remove')}><XMarkIcon className="h-4 w-4" aria-hidden="true" /></button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className={linkStyle} aria-expanded={pickerOpen} onClick={() => setPickerOpen(!pickerOpen)}>
                {t(pickerOpen ? 'closePicker' : 'openPicker')}
              </button>
              <span className="text-xs tabular-nums text-gray-600">{t('count', { count: entries.length, max: data.maxEntries })}</span>
            </div>
            {pickerOpen && <HighlightPicker maxEntries={data.maxEntries} selected={entries} saving={saving} onAdd={(entry) => changeEntries([...entries, entry])} />}
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-brand-border pt-4">
              <button type="button" onClick={saveHighlights} disabled={!dirty || saving} className="rounded-lg bg-charcoal px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
                {t(saving ? 'saving' : 'save')}
              </button>
              {dirty && <button type="button" disabled={saving} className={linkStyle} onClick={() => changeEntries(null)}>{t('discard')}</button>}
              {feedback === 'saved' && <p role="status" className="text-sm text-green-700">{t('saved')}</p>}
              {feedback && feedback !== 'saved' && <p role="alert" className="text-sm text-red-700">{t(feedback)} {feedback === 'conflict' && <button type="button" className={linkStyle} onClick={reload}>{t('reload')}</button>}</p>}
            </div>
          </>
        )}
      </Card>
    </section>
  );
}
