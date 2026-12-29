'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { positionAPI } from '@/lib/api/positions';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { useDirectoryCountry } from '@/hooks/useDirectoryCountry';
import { blindQuizPolicy } from '@/lib/utils/quizPublisher';
import PartyAgreementResults, { answerLabels } from '@/components/positions/PartyAgreementResults';
import PolicyExplanation from '@/components/positions/PolicyExplanation';
import QuizShare from './QuizShare';

const roundSize = 10;
const maxSessionQuestions = 120;
const draftKey = 'appofasi:policy-quiz:v1';
const answers = [1, -1, 2];
const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 px-3 text-center text-sm font-semibold hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50';
const textLink = 'inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 underline';

async function loadQuestions(userId, countryCode, previous = []) {
  const seen = new Set(previous.map(policy => policy.positionId ?? policy.id));
  const filters = { pool: 'quiz', countryCode, voteView: userId ? 'unanswered' : 'all', sort: 'shuffle', seed: 1 + Math.floor(Math.random() * 2147483646), ...(seen.size ? { excludePositionIds: [...seen].join(',') } : {}) };
  const { data } = await positionAPI.list(filters);
  // The backend already guarantees party-first ordering over the whole eligible pool.
  return [...new Map(data.positions.filter(policy => policy && !seen.has(policy.positionId ?? policy.id)).map(policy => [policy.positionId ?? policy.id, policy])).values()].slice(0, Math.min(roundSize, maxSessionQuestions - previous.length));
}

function readDraft(userId, countryCode) {
  try {
    const raw = sessionStorage.getItem(draftKey + ':' + countryCode) || (countryCode === 'GR' ? sessionStorage.getItem(draftKey) : null);
    const draft = JSON.parse(raw);
    if (!draft || !Array.isArray(draft.questions) || !Array.isArray(draft.entries)) return null;
    if (userId) return draft.saveRequested && (!draft.ownerId || draft.ownerId === userId) ? draft : null;
    return draft.ownerId ? null : draft;
  } catch {
    return null;
  }
}

function writeDraft(draft, countryCode) {
  try {
    const key = draftKey + ':' + countryCode;
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    if (countryCode === 'GR') sessionStorage.removeItem(draftKey);
    return true;
  } catch {
    return false;
  }
}

function QuizRound({ userId, standalone, countryCode }) {
  const t = useTranslations('policyQuiz');
  const returnPath = standalone ? '/quiz#policy-vote' : '/#policy-vote';
  const journey = useTranslations('signupJourney');
  const [attempt, setAttempt] = useState(0);
  const [round, setRound] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const savingRequest = useRef(null);
  const focusTarget = useRef(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const draft = await Promise.resolve(readDraft(userId, countryCode));
        if (!active) return;
        if (draft && attempt === 0) {
          moveFocus.current = Boolean(userId && window.location.hash === '#policy-vote');
          setRound(draft);
        } else {
          const questions = await loadQuestions(userId, countryCode);
          if (active) setRound({ questions, entries: [], step: 0 });
        }
      } catch {
        if (active) setLoadError(true);
      }
    }
    load();
    return () => { active = false; };
  }, [attempt, userId, countryCode]);

  useEffect(() => () => savingRequest.current?.abort(), []);

  useEffect(() => {
    if (round && moveFocus.current) {
      focusTarget.current?.focus();
      moveFocus.current = false;
    }
  }, [round]);

  const original = round?.questions[round.step];
  const revealed = Boolean(round?.entries[round.step]?.value);
  const policy = original && !revealed ? blindQuizPolicy(original) : original;
  const complete = round?.questions.length > 0 && !policy;
  const responses = (round?.entries || []).flatMap((entry, index) => entry ? [{ ...entry, policy: round.questions[index] }] : []);
  const source = revealed ? (policy.sources?.find(item => item.originalSourceUrl) ?? policy.sources?.[0]) : null;

  function updateRound(next) {
    if (!userId || next.saveRequested) writeDraft(next, countryCode);
    setRound(next);
  }

  async function continueRound() {
    if (round.questions.length >= maxSessionQuestions || round.exhausted) return;
    const request = new AbortController();
    savingRequest.current = request;
    setSaving(true);
    setError('');
    try {
      const questions = await loadQuestions(userId, countryCode, round.questions);
      if (request.signal.aborted) return;
      if (!questions.length) updateRound({ ...round, exhausted: true });
      else {
        // Previous results and guest answers remain available for saving.
        moveFocus.current = true;
        setSaved(false);
        updateRound({ ...round, saveRequested: false, questions: [...round.questions, ...questions] });
      }
    } catch {
      if (!request.signal.aborted) setError('load_error');
    } finally {
      if (!request.signal.aborted) setSaving(false);
    }
  }

  function restart() {
    if (round && (!userId || round.saveRequested)) writeDraft(null, countryCode);
    setLoadError(false);
    setError('');
    setSaved(false);
    setRound(null);
    moveFocus.current = true;
    setAttempt(value => value + 1);
  }

  async function answer(value) {
    setError('');
    if (userId) {
      setSaving(true);
      try {
        await positionAPI.vote(policy.id, value);
      } catch (failure) {
        setError(failure.status === 404 || failure.status === 409 ? 'position_unavailable' : 'answer_error');
        return;
      } finally {
        setSaving(false);
      }
    }
    moveFocus.current = true;
    updateRound({ ...round, entries: [...round.entries, { value }] });
  }

  function advance() {
    setError('');
    moveFocus.current = true;
    updateRound({ ...round, step: round.step + 1, entries: revealed ? round.entries : [...round.entries, null] });
  }

  function prepareSave(event) {
    setError('');
    if (writeDraft({ ...round, saveRequested: true }, countryCode)) return;
    event.preventDefault();
    setError('storage_error');
  }

  async function saveAnswers() {
    const request = new AbortController();
    savingRequest.current = request;
    setSaving(true);
    setError('');
    let draft = { ...round, ownerId: userId };
    updateRound(draft);
    try {
      for (const [index, entry] of draft.entries.entries()) {
        if (!entry || entry.status) continue;
        let status = 'saved';
        try {
          await positionAPI.vote(draft.questions[index].id, entry.value, request.signal);
        } catch (failure) {
          if (failure.status !== 404 && failure.status !== 409) throw failure;
          status = 'unavailable';
        }
        if (request.signal.aborted) return;
        const entries = [...draft.entries];
        entries[index] = { ...entry, status };
        draft = { ...draft, entries };
        updateRound(draft);
      }
      writeDraft(null, countryCode);
      setSaved(true);
    } catch {
      if (!request.signal.aborted) setError('save_error');
    } finally {
      if (!request.signal.aborted) setSaving(false);
    }
  }

  return (
    <article id="policy-vote" className={`scroll-mt-24 border border-brand-border bg-white p-5 text-charcoal ${standalone ? 'rounded-2xl shadow-sm sm:p-8' : 'rounded-xl'}`}>
      <h2 className={standalone ? 'sr-only' : 'text-xl font-bold'}>{t('title')}</h2>
      {loadError ? (
        <div className="mt-3 space-y-3" role="alert">
          <p>{t('load_error')}</p>
          <button type="button" className={button} onClick={restart}>{t('retry')}</button>
        </div>
      ) : !round ? <p className="mt-3 text-sm text-gray-600" role="status">{t('loading')}</p>
        : !round.questions.length ? <p className="mt-3 text-sm text-gray-600">{t(userId ? 'none_unanswered' : 'none_available')}</p>
          : complete ? (
            <div className={standalone ? 'space-y-4' : 'mt-4 space-y-3'}>
              <h3 ref={focusTarget} tabIndex={-1} className="text-lg font-semibold">{t('results')}</h3>
              <p className="text-sm text-gray-700">{t('completed', { count: responses.length, total: round.questions.length })}</p>
              {responses.length > 0 && <>
                <details className="text-sm text-gray-700">
                  <summary className="cursor-pointer font-semibold text-blue-700">{t('scoring')}</summary>
                  <p className="mt-2">{t('agreement_help')}</p>
                  <p className="mt-2">{t('sample_note')}</p>
                </details>
                <PartyAgreementResults answers={responses} />
              </>}
              {saved && <p role="status" className="text-sm text-gray-700">{t('saved', {
                count: responses.filter(entry => entry.status === 'saved').length,
                unavailable: responses.filter(entry => entry.status === 'unavailable').length,
              })}</p>}
              {userId && round.saveRequested && !saved && <p className="text-sm text-gray-700">{t('save_help')}</p>}
              <div className="flex flex-wrap gap-3">
                {!round.exhausted && round.questions.length < maxSessionQuestions && (!userId || !round.saveRequested || saved) && (
                  <button type="button" disabled={saving} className={primary} onClick={continueRound}>{t('continue_round')}</button>
                )}
                {!userId && responses.length > 0 && <>
                  <Link href={buildAuthPath('/register', returnPath)} onClick={prepareSave} className={primary}>{t('register_to_save')}</Link>
                  <Link href={buildAuthPath('/login', returnPath)} onClick={prepareSave} className={textLink}>{t('login_to_save')}</Link>
                </>}
                {userId && round.saveRequested && !saved && (
                  <button type="button" disabled={saving} className={primary} onClick={saveAnswers}>{t(saving ? 'saving' : 'save')}</button>
                )}
                <button type="button" disabled={saving} className={button} onClick={restart}>{t('restart')}</button>
              </div>
              {round.exhausted && <p role="status" className="text-sm text-gray-700">{t('no_more_round_questions')}</p>}
            </div>
          ) : policy && (
            <div className={standalone ? 'space-y-4' : 'mt-4 space-y-3'} key={policy.id}>
              <div className="flex items-center gap-3 text-sm font-medium text-gray-700">
                <span>{t('progress', { current: round.step + 1, total: round.questions.length })}</span>
                <progress aria-label={t('progress_label')} value={round.step + Number(revealed)} max={round.questions.length} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-sand accent-copper [&::-webkit-progress-bar]:bg-sand [&::-webkit-progress-value]:bg-copper" />
              </div>
              <h3 ref={revealed ? null : focusTarget} tabIndex={revealed ? undefined : -1} className={standalone ? 'break-words text-xl font-bold sm:text-2xl' : 'text-lg font-semibold'}>{standalone ? policy.title : journey('policy_title')}</h3>
              {!standalone && !revealed && <p className="text-sm text-gray-700">{t('reveal_help')}</p>}
              {!standalone && <p className="break-words font-semibold">{policy.title}</p>}
              <p className="whitespace-pre-line break-words">{policy.body}</p>
              {revealed ? (
                <div className="rounded-lg bg-blue-50 p-3">
                  <p className="mb-1 text-sm">{t(answerLabels[round.entries[round.step].value])}</p>
                  <p ref={focusTarget} tabIndex={-1} className="break-words font-semibold">{t('publisher', { name: policy.position.organization.name })}</p>
                  {source && <a className={textLink} href={source.originalSourceUrl || source.sourceUrl} target="_blank" rel="noopener noreferrer">{t('source')}</a>}
                  <div className={source ? '' : 'mt-3'}>
                    <button type="button" className={primary} onClick={advance}>{t(round.step + 1 === round.questions.length ? 'see_results' : 'next')}</button>
                  </div>
                </div>
              ) : (
                <>
                  {standalone && <p className="font-semibold">{journey('policy_title')}</p>}
                  {userId && <p className="text-sm text-gray-600">{t('autosave')}</p>}
                  <div className="grid gap-2 min-[460px]:grid-cols-3">
                    {answers.map(value => <button type="button" disabled={saving} className={`${button} ${standalone ? 'min-h-12 border-brand-border bg-ivory text-charcoal hover:border-copper hover:bg-sand' : ''}`} key={value} onClick={() => answer(value)}>{t(answerLabels[value])}</button>)}
                  </div>
                  <PolicyExplanation policy={policy} />
                  <button type="button" disabled={saving} className={textLink} onClick={advance}>{t('skip')}</button>
                </>
              )}
            </div>
          )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{t(error)}</p>}
      {userId && !saving && <Link className={`${textLink} mt-2`} href="/profile#party-alignment" scroll={false}>{journey('policy_results_link')}</Link>}
      {(complete || (standalone && policy)) && <div className="mt-5"><QuizShare /></div>}
    </article>
  );
}

export default function PolicyQuiz({ standalone = false }) {
  const { user, loading } = useAuth();
  const countryCode = useDirectoryCountry();
  return loading ? <div id="policy-vote" aria-busy="true" /> : <QuizRound key={String(user?.id ?? 'guest') + ':' + countryCode} userId={user?.id} standalone={standalone} countryCode={countryCode} />;
}
