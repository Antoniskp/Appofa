'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { articleAPI } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ToastProvider';

function activePriority(article) {
  return article?.newsPriority && Date.parse(article.priorityUntil) > Date.now() ? article.newsPriority : 'normal';
}

export function NewsPriorityFields({ article, value, onChange }) {
  const t = useTranslations('news');
  const locale = useLocale();
  const current = activePriority(article);
  const priority = value?.newsPriority || current;
  const max = priority === 'breaking' ? 3 : 48;
  const hours = value?.priorityHours;
  const expiry = value ? (hours ? Date.now() + Number(hours) * 3600000 : NaN) : Date.parse(article?.priorityUntil);
  const inputStyle = 'mt-1 block w-full rounded-md border border-gray-300 bg-white p-2 text-sm text-gray-900';
  return (
    <fieldset className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      <label className="block font-medium">
        {t('priority')}
        <select name="newsPriority" className={inputStyle} value={value ? priority : current === 'normal' ? 'normal' : 'keep'}
          onChange={event => {
            const newsPriority = event.target.value;
            if (newsPriority === 'keep') return onChange(null);
            onChange(newsPriority === 'normal' ? { newsPriority } :
              { newsPriority, priorityHours: newsPriority === 'breaking' ? 2 : 24 });
          }}>
          {current !== 'normal' && <option value="keep">{t(current)} · {t('keepExpiry')}</option>}
          {['normal', 'featured', 'breaking'].map(level => <option key={level} value={level}>{t(level)}</option>)}
        </select>
      </label>
      {value && priority !== 'normal' && (
        <label className="block font-medium">
          {t('duration')} (1–{max})
          <input type="number" className={inputStyle} min={1} max={max} required value={hours}
            onChange={event => onChange({ ...value, priorityHours: event.target.value === '' ? '' : Number(event.target.value) })} />
        </label>
      )}
      {priority !== 'normal' && Number.isFinite(expiry) && (
        <p className="text-gray-600">{t('expires')} · {new Date(expiry).toLocaleString(locale, {
          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
        })}</p>
      )}
    </fieldset>
  );
}

export function NewsPriorityAction({ article, onSaved }) {
  const t = useTranslations('news');
  const { addToast } = useToast();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(null);
  const [saving, setSaving] = useState(false);
  if (article.type !== 'news' || !article.newsApprovedAt || article.status !== 'published') return null;
  const current = activePriority(article);
  async function save(event) {
    event.preventDefault();
    if (!value || saving) return;
    setSaving(true);
    try {
      const result = await articleAPI.update(article.id, value);
      if (!result.success) throw new Error(result.message);
      setOpen(false);
      addToast(t('prioritySaved'), { type: 'success' });
      onSaved();
    } catch (error) {
      addToast(error.message || t('priorityError'), { type: 'error' });
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <button type="button" className="block py-2 text-sm font-medium text-blue-700 hover:underline"
        onClick={() => { setValue(null); setOpen(true); }}>
        {current === 'normal' ? t('priority') : t(current)}
      </button>
      {open && <Modal isOpen onClose={() => !saving && setOpen(false)} title={t('priority')} size="sm">
        <form onSubmit={save} className="space-y-4">
          <p className="font-semibold">{article.title}</p>
          <NewsPriorityFields article={article} value={value} onChange={setValue} />
          <button type="submit" disabled={!value || saving}
            className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
            {t('savePriority')}
          </button>
        </form>
      </Modal>}
    </>
  );
}
