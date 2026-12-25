import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { feedbackAPI } from '@/lib/api/platformFeedback';

export default function SuggestPerson({ name }) {
  const t = useTranslations('competitions');
  const [status, setStatus] = useState('');
  const [requestId] = useState(() => globalThis.crypto.randomUUID());
  async function submit(event) {
    event.preventDefault();
    const details = new FormData(event.currentTarget).get('details').trim();
    setStatus('saving');
    try {
      await feedbackAPI.create({ requestId, type: 'idea', isPrivate: true, sourcePath: '/competitions',
        title: t('suggest') + ' — ' + name, details });
      setStatus('sent');
    } catch { setStatus('error'); }
  }
  return (
    <details>
      <summary className="cursor-pointer font-semibold underline">{t('suggest')}</summary>
      {status === 'sent' ? <p role="status">{t('sent')}</p> : (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <label className="block text-sm">{t('privateRequest')} <strong>{name}</strong>
            <textarea name="details" maxLength={1000} placeholder={t('context')} className="mt-2 block w-full rounded-lg border p-3" />
          </label>
          <button disabled={status === 'saving'} className="rounded-full bg-stone-900 px-4 py-2 text-white">{t('send')}</button>
          {status === 'error' && <p role="alert">{t('error')}</p>}
        </form>
      )}
    </details>
  );
}
