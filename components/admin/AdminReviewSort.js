'use client';

import { useTranslations } from 'next-intl';

export default function AdminReviewSort({ value, onChange, oldest = 'asc', newest = 'desc' }) {
  const t = useTranslations('adminWorkspace');
  return <label className="grid gap-1 text-sm font-medium">
    {t('sort')}
    <select value={value} onChange={event => onChange(event.target.value)} className="min-h-10 rounded-md border border-gray-300 bg-white px-3">
      <option value={oldest}>{t('oldestFirst')}</option>
      <option value={newest}>{t('newestFirst')}</option>
    </select>
  </label>;
}
