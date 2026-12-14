'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAsyncData } from '@/hooks/useAsyncData';
import { organizationAPI } from '@/lib/api';

function namesByOffice(snapshot) {
  return Object.fromEntries((snapshot?.picks || []).map(pick => [pick.slug, pick.name]));
}

export default function PartyCabinet({ organizationId, canEdit }) {
  const t = useTranslations('organizations');
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [names, setNames] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { data, loading, error: loadError, setData } = useAsyncData(
    async () => (await organizationAPI.getCabinet(organizationId, canEdit)).data,
    [organizationId, canEdit],
  );
  if (loading) return <p role="status">{t('cabinet_loading')}</p>;
  if (loadError) return <p role="alert">{loadError}</p>;
  const { positions, current, published } = data;
  const visible = namesByOffice(published);
  const picks = positions.filter(({ slug }) => names[slug]?.trim()).map(({ slug }) => ({ slug, name: names[slug].trim() }));
  const count = editing ? picks.length : positions.filter(({ slug }) => visible[slug]).length;

  async function save(publish) {
    if (publish && !window.confirm(t('cabinet_confirm', { count: picks.length }))) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data: saved } = await organizationAPI.saveCabinet(organizationId, { baseId: current?.id ?? null, picks, publish });
      setData({ positions, current: saved, published: publish ? saved : published });
      setNotice(t(publish ? 'cabinet_published' : 'cabinet_saved'));
      setEditing(false);
    } catch (err) {
      setError(err.status === 409 ? t('cabinet_conflict') : err.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-4">
    <div>
      <h2 className="text-xl font-semibold">{t('tab_cabinet')}</h2>
      <p className="mt-1 text-sm leading-relaxed text-stone-600">{t('cabinet_hint')}</p>
    </div>
    {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {canEdit && positions.length > 0 && !editing && (
      <button type="button" className="btn-secondary text-sm" onClick={() => {
        setNames(namesByOffice(current));
        setEditing(true);
        setNotice('');
        setError('');
      }}>{t(current && !current.published ? 'cabinet_resume' : 'cabinet_edit')}</button>
    )}
    {!positions.length ? <p>{t('cabinet_unavailable')}</p> : !editing && !published ? (
      <p className="rounded-xl border border-dashed border-brand-border p-6 text-center text-sm text-stone-600">{t('cabinet_empty')}</p>
    ) : <>
      <div className="rounded-xl bg-ivory px-4 py-3 text-sm">
        <strong>{t('cabinet_count', { count, total: positions.length })}</strong>
        <p className="mt-1 text-stone-600">{editing ? t('cabinet_draft') : t('cabinet_date', { date: new Date(published.createdAt).toLocaleDateString(locale) })}</p>
      </div>
      <ul className="divide-y divide-brand-border">
        {positions.map(({ slug, title, titleEn }) => {
          const label = locale === 'el' ? title : titleEn || title;
          return <li key={slug} className="py-3 text-sm">
            {editing ? <label className="block font-medium">{label}
              <input value={names[slug] || ''} maxLength={200} disabled={saving} placeholder={t('cabinet_name')}
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 font-normal"
                onChange={event => setNames({ ...names, [slug]: event.target.value })} />
            </label> : <div className="grid gap-1 sm:grid-cols-2 sm:gap-4">
              <span className="text-stone-600">{label}</span>
              {visible[slug] ? <strong>{visible[slug]}</strong> : <span className="italic text-stone-500">{t('cabinet_vacant')}</span>}
            </div>}
          </li>;
        })}
      </ul>
      {editing && <div className="sticky bottom-0 space-y-2 border-t border-brand-border bg-white py-3">
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" disabled={saving || !picks.length} onClick={() => save(true)} className="btn-primary">{t('cabinet_publish')}</button>
          <button type="button" disabled={saving} onClick={() => save(false)} className="btn-secondary">{t('cabinet_save')}</button>
          <button type="button" disabled={saving} onClick={() => setEditing(false)} className="px-3">{t('cancel')}</button>
        </div>
      </div>}
    </>}
  </section>;
}
