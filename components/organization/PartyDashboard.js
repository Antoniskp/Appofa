'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { organizationAPI } from '@/lib/api';

const fields = [
  ['website', 'website', 'url'],
  ['contactEmail', 'contact_email', 'email'],
  ['logo', 'logo', 'text'],
  ['address', 'address', 'text'],
];
const input = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal';

export default function PartyDashboard({ organization, openSection, onSaved }) {
  const t = useTranslations('organizations');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const sections = ['tab_roles', 'tab_positions', ...(organization.isPublic ? ['tab_cabinet', 'tab_ballots'] : []), 'tab_finances', 'tab_analytics'];

  async function save(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await organizationAPI.update(organization.id, data);
      onSaved(response.data.organization);
      setNotice(t('updated_successfully'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-5">
    <div>
      <h2 className="text-xl font-semibold">{t('tab_dashboard')}</h2>
      <p className="mt-1 text-sm text-stone-600">{t('party_approved')}</p>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {sections.map(tab => <button key={tab} type="button" onClick={() => openSection(tab)}
        className="flex items-center justify-between gap-3 rounded-xl border border-brand-border px-4 py-3 text-left text-sm font-semibold text-blue-700 hover:bg-ivory">
        {t(tab)}<span aria-hidden="true">→</span>
      </button>)}
    </div>
    <form onSubmit={save} className="space-y-4 border-t border-brand-border pt-5 text-sm" onChange={() => setNotice('')}>
      <h3 className="text-base font-semibold">{t('party_details')}</h3>
      <label className="block font-medium">{t('description')}
        <textarea name="description" rows={6} maxLength={20000} defaultValue={organization.description || ''} className={input} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([name, label, type]) => <label key={name} className="min-w-0 font-medium">{t(label)}
          <input name={name} type={type} maxLength={type === 'email' ? 255 : 500} defaultValue={organization[name] || ''} className={input} />
        </label>)}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {notice && <p role="status" className="text-green-800">{notice}</p>}
      <button type="submit" className="btn-primary" disabled={saving}>{t('party_save')}</button>
    </form>
    <Link href="/feedback" className="inline-block text-sm font-medium text-blue-700 hover:underline">{t('party_feedback')}</Link>
  </section>;
}
