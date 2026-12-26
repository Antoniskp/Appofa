'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api/client';
import CommentsThread from '@/components/comments/CommentsThread';
import LoginLink from '@/components/ui/LoginLink';
import ReportButton from '@/components/ReportButton';

const answers = ['positive', 'neutral', 'negative'];
const colors = { positive: 'bg-emerald-600', neutral: 'bg-slate-400', negative: 'bg-rose-600' };

export default function ProjectParticipation({ projectId, endpoint, initial }) {
  const t = useTranslations('projectParticipation');
  const { user } = useAuth();
  const [results, setResults] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function vote(question, answer) {
    setPending(true);
    setError(false);
    try {
      const response = await apiRequest(endpoint + '/vote', { method: 'PUT', body: JSON.stringify({ question, answer }) });
      setResults(response.opinions);
    } catch (err) {
      setError(err.code === 'EMAIL_VERIFICATION_REQUIRED' ? 'verify' : 'error');
    } finally {
      setPending(false);
    }
  }

  return <section id="participation" className="scroll-mt-36 border-t border-slate-200 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">{t('title')}</h2>
      <ReportButton contentType="project" contentId={projectId} label={t('report')} />
    </div>
    <p className="mt-1 text-sm text-slate-600">{t('note')}</p>
    <div className="my-4 grid gap-4 md:grid-cols-2">
      {['support', 'execution'].map(question => {
        const counts = results?.[question];
        if (!counts) return null;
        const total = answers.reduce((sum, key) => sum + counts[key], 0);
        return <fieldset key={question} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <legend className="float-left mb-3 w-full font-semibold">{t(question)}</legend>
          <div className="clear-both flex h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            {answers.map(key => <span key={key} className={colors[key]} style={{ width: counts[key] * 100 / (total || 1) + '%' }} />)}
          </div>
          <div className="my-3 grid grid-cols-3 gap-2">
            {answers.map(key => <button key={key} type="button" disabled={!user || pending}
              aria-pressed={counts.mine === key} onClick={() => vote(question, key)}
              className="rounded-lg border border-slate-200 bg-white px-1 py-2 text-sm enabled:hover:border-blue-500 aria-pressed:border-blue-700 aria-pressed:bg-blue-50 aria-pressed:ring-1 aria-pressed:ring-blue-700">
              <span className={`mr-1 inline-block size-2 rounded-full ${colors[key]}`} />{t(key)}
              <strong className="block">{counts[key]}{total > 0 && <span className="ml-1 text-xs font-normal text-slate-600">({Math.round(100 * counts[key] / total)}%)</span>}</strong>
            </button>)}
          </div>
          <div className="flex flex-wrap justify-between gap-1 text-xs text-slate-600" aria-live="polite">
            <span>{t('responses')} · {total}</span>
            {counts.mine && <button type="button" disabled={pending} className="text-blue-700 underline"
              onClick={() => vote(question, null)}>{t('withdraw')}</button>}
          </div>
        </fieldset>;
      })}
    </div>
    {!user && <LoginLink className="text-sm font-semibold text-blue-700 underline">{t('login')}</LoginLink>}
    {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
    <CommentsThread entityType="project" entityId={projectId} title={t('discussion')} />
  </section>;
}
