'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';

const endpoint = '/api/suggestions/link-reviews';

function Submission({ submission }) {
  const t = useTranslations('linkReviews');
  const { title, body, category, photos, ...details } = submission.values;
  const tags = Array.isArray(submission.tags) ? submission.tags.filter(tag => typeof tag === 'string') : [];
  return <div className="space-y-2 break-words">
    {title && <strong>{title}</strong>}
    {body && <p className="whitespace-pre-wrap">{body}</p>}
    {typeof category === 'string' && <p>{category}</p>}
    {tags.length > 0 && <p>{tags.join(' · ')}</p>}
    {photos?.map(photo => <p key={photo.id}>{photo.caption}</p>)}
    <details>
      <summary className="cursor-pointer">{t('details')}</summary>
      <pre className="whitespace-pre-wrap break-all text-sm">{JSON.stringify({ ...details, photos }, null, 2)}</pre>
    </details>
  </div>;
}

export default function LinkReviews() {
  const t = useTranslations('linkReviews');
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const result = await apiRequest(endpoint);
    setRows(result.data);
    setError('');
  }, []);

  useEffect(() => {
    refresh().catch(err => setError(err.message));
  }, [refresh]);

  async function decide(id, decision) {
    setBusy(true);
    try {
      await apiRequest(endpoint + '/' + id, { method: 'POST', body: JSON.stringify({ decision }) });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!rows.length && !error) return null;
  return <section className="mb-8 space-y-3">
    <h2 className="text-xl font-semibold">{t('title')}</h2>
    <p>{t('note')}</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {rows.map(({ id, authorId, submission }) => (
      <article key={id} className="space-y-2 rounded-lg border bg-white p-4">
        <h3 className="font-semibold">{t(submission.kind)} · {t('author')} #{authorId}</h3>
        {submission.targetId && <a className="underline" href={'/suggestions/' + submission.targetId}>{t('original')}</a>}
        <Submission submission={submission} />
        <div className="flex gap-4">
          <button disabled={busy} className="rounded bg-green-800 px-3 py-2 text-white" onClick={() => decide(id, 'approve')}>{t('approve')}</button>
          <button disabled={busy} className="text-red-800 underline" onClick={() => decide(id, 'reject')}>{t('reject')}</button>
        </div>
      </article>
    ))}
  </section>;
}
