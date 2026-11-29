'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpIcon, BoltIcon, BugAntIcon, LightBulbIcon } from '@heroicons/react/24/outline';
import { v4 as uuid } from 'uuid';
import LoginLink from '@/components/ui/LoginLink';
import { FeedbackCard, FeedbackListState, FeedbackPager, actionClass, fieldClass, primaryClass } from '@/components/feedback/FeedbackItems';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useAuth } from '@/lib/auth-context';
import { feedbackAPI } from '@/lib/api/platformFeedback';
import { limits, types } from '@/config/platformFeedback.json';

const draftKey = 'appofa-feedback-draft-v1';
const icons = { bug: BugAntIcon, improvement: BoltIcon, idea: LightBulbIcon };
const panes = ['new', 'community', 'mine'];

function newDraft(sourcePath = null) {
  return { requestId: null, type: 'bug', title: '', details: '', sourcePath, isPrivate: false };
}

function FeedbackList({ view, user, authLoading }) {
  const t = useTranslations('feedback');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [voteError, setVoteError] = useState(false);
  const [voting, setVoting] = useState(false);
  const { data, loading, error, refetch, setData } = useAsyncData(
    () => feedbackAPI.list(view, { type: type || undefined, sort, page }),
    [view, user?.id, type, sort, page],
  );
  const mine = view === 'mine';

  async function vote(item) {
    setVoteError(false);
    setVoting(true);
    try {
      const result = await feedbackAPI.vote(item.id, !item.voted);
      if (sort === 'top') {
        await refetch();
      } else {
        setData(current => ({ ...current, items: current.items.map(entry => entry.id === item.id ? { ...entry, ...result } : entry) }));
      }
    } catch {
      setVoteError(true);
    } finally {
      setVoting(false);
    }
  }

  return (
    <section className="space-y-4" aria-label={t('tabs.' + view)}>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-gray-800">
          {t('category')}
          <select value={type} disabled={voting} onChange={event => { setType(event.target.value); setPage(1); }} className={fieldClass + ' mt-1'}>
            <option value="">{t('allTypes')}</option>
            {types.map(value => <option value={value} key={value}>{t('types.' + value)}</option>)}
          </select>
        </label>
        {!mine && (
          <label className="text-sm font-medium text-gray-800">
            {t('sort')}
            <select value={sort} disabled={voting} onChange={event => { setSort(event.target.value); setPage(1); }} className={fieldClass + ' mt-1'}>
              <option value="newest">{t('newest')}</option>
              <option value="top">{t('top')}</option>
            </select>
          </label>
        )}
      </div>
      {voteError && <p role="alert" className="text-sm text-red-700">{t('voteError')}</p>}
      {loading || error || !data?.items.length ? (
        <FeedbackListState loading={loading} error={error} retry={refetch} empty={mine ? 'emptyMine' : 'emptyCommunity'} />
      ) : data.items.map(item => (
        <FeedbackCard key={item.id} item={item} showVisibility={mine}>
          {mine && item.published && <p className="mt-3 text-sm text-gray-600">{t('votes', { count: item.voteCount })}</p>}
          {!mine && (
            <div className="mt-3">
              {authLoading ? <span className="text-sm text-gray-600">{t('votes', { count: item.voteCount })}</span> : user ? (
                <button type="button" aria-pressed={item.voted} disabled={voting} onClick={() => vote(item)}
                  className={actionClass + (item.voted ? ' !border-blue-600 !bg-blue-50 !text-blue-800' : '')}>
                  <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
                  {t(item.type === 'bug' ? 'voteBug' : 'voteIdea')} <span>{item.voteCount}</span>
                </button>
              ) : (
                <LoginLink className={actionClass} aria-label={t('signInToVote', { count: item.voteCount })}>
                  <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
                  {t('votes', { count: item.voteCount })}
                </LoginLink>
              )}
            </div>
          )}
        </FeedbackCard>
      ))}
      {!loading && !error && <FeedbackPager page={page} hasMore={data?.hasMore} onPageChange={setPage} disabled={voting} />}
    </section>
  );
}

export default function FeedbackPageClient({ sourcePath }) {
  const t = useTranslations('feedback');
  const { user, loading: authLoading } = useAuth();
  const [pane, setPane] = useState('new');
  const [draft, setDraft] = useState(null);
  const [draftSaved, setDraftSaved] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const empty = newDraft(sourcePath);
    try {
      const saved = JSON.parse(window.localStorage.getItem(draftKey));
      if (saved && typeof saved === 'object') {
        setDraft({ ...empty, ...saved });
        setDraftSaved(true);
        return;
      }
    } catch {
      // The form is still usable if the browser blocks storage.
    }
    setDraft(empty);
  }, [sourcePath]);

  function saveDraft(next) {
    setDraft(next);
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(next));
      setDraftSaved(true);
    } catch {
      setDraftSaved(false);
    }
  }

  function update(fields) {
    setResult(null);
    saveDraft({ ...draft, ...fields, requestId: null });
  }

  async function submit(event) {
    event.preventDefault();
    if (!user || !draft?.title.trim() || submitting) return;
    setResult(null);
    setSubmitting(true);
    const submission = { ...draft, requestId: draft.requestId || uuid() };
    saveDraft(submission);
    try {
      await feedbackAPI.create(submission);
      try { window.localStorage.removeItem(draftKey); } catch { /* Browser storage is optional. */ }
      setDraft(newDraft());
      setDraftSaved(null);
      setResult('submitted');
    } catch {
      setResult('submitError');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-ivory py-6 sm:py-12">
      <div className="app-container mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">{t('title')}</h1>
        <p className="mt-2 max-w-lg text-gray-700">{t('description')}</p>
        <nav aria-label={t('title')} className="mb-5 mt-5 flex flex-wrap gap-1.5 rounded-xl border border-brand-border bg-white p-1.5">
          {panes.map(value => (
            <button type="button" key={value} disabled={submitting} aria-pressed={pane === value}
              onClick={() => setPane(value)}
              className={'min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ' +
                (pane === value ? 'bg-blue-700 text-white' : 'text-gray-700 hover:bg-blue-50')}>
              {t('tabs.' + value)}
            </button>
          ))}
        </nav>
        {pane === 'new' && (
          <form className="space-y-4 rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-6" onSubmit={submit}>
            {result === 'submitted' && (
              <div role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">
                {t('submitted')}{' '}
                <button type="button" onClick={() => setPane('mine')} className="min-h-11 font-semibold underline underline-offset-2">{t('tabs.mine')}</button>
              </div>
            )}
            <fieldset disabled={!draft || submitting} className="grid min-w-0 gap-4">
              <div role="group" aria-label={t('category')} className="grid grid-cols-3 gap-2">
                {types.map(value => {
                  const Icon = icons[value];
                  const selected = (draft?.type || 'bug') === value;
                  return (
                    <button key={value} type="button" aria-pressed={selected} onClick={() => update({ type: value })}
                      className={'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-center text-xs font-semibold leading-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 sm:text-sm ' +
                        (selected ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-200 text-gray-700 hover:bg-gray-50')}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      {t('types.' + value)}
                    </button>
                  );
                })}
              </div>
              <label className="text-sm font-medium text-gray-900">
                {t('note')}
                <input value={draft?.title || ''} onChange={event => update({ title: event.target.value })} required
                  maxLength={limits.title} placeholder={t('placeholders.' + (draft?.type || 'bug'))} className={fieldClass + ' mt-1'} />
              </label>
              <label className="text-sm font-medium text-gray-900">
                {t('details')}
                <textarea value={draft?.details || ''} onChange={event => update({ details: event.target.value })}
                  maxLength={limits.details} rows={3} placeholder={t(draft?.type === 'bug' ? 'bugDetails' : 'ideaDetails')}
                  className={fieldClass + ' mt-1 resize-y'} />
              </label>
              {draft?.sourcePath && (
                <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-gray-50 px-3">
                  <p className="min-w-0 break-all py-2 text-sm text-gray-600">{t('source', { path: draft.sourcePath })}</p>
                  <button type="button" className="min-h-11 text-sm font-semibold text-blue-800 underline" onClick={() => update({ sourcePath: null })}>
                    {t('removeSource')}
                  </button>
                </div>
              )}
              <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" checked={draft?.isPrivate || false} onChange={event => update({ isPrivate: event.target.checked })}
                  className="h-5 w-5 shrink-0 accent-blue-700" />
                <span>
                  <span className="block font-medium">{t('privateOption')}</span>
                  <span className="block text-gray-600">{t('publicationHint')}</span>
                </span>
              </label>
            </fieldset>
            {result === 'submitError' && <p role="alert" className="text-sm text-red-700">{t('submitError')}</p>}
            <div className="grid gap-2">
              {authLoading || user ? (
                <button type="submit" disabled={!draft?.title.trim() || authLoading || submitting} className={primaryClass}>
                  {t(submitting ? 'sending' : 'send')}
                </button>
              ) : (
                <LoginLink className={primaryClass}>{t('signInToSend')}</LoginLink>
              )}
              <p role="status" className="text-sm text-gray-600">
                {t(draftSaved === false ? 'draftUnavailable' : draftSaved ? 'draftSaved' : 'draftHint')}
              </p>
            </div>
          </form>
        )}
        {pane === 'community' && <FeedbackList key="community" view={pane} user={user} authLoading={authLoading} />}
        {pane === 'mine' && (authLoading ? <FeedbackListState loading /> : user ? (
          <FeedbackList key={'mine-' + user.id} view={pane} user={user} />
        ) : <LoginLink className={primaryClass}>{t('signInToView')}</LoginLink>)}
      </div>
    </div>
  );
}
