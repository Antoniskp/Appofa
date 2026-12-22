'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { organizationAPI } from '@/lib/api/organizations';
import { useAsyncData } from '@/hooks/useAsyncData';

const field = 'mt-1 block w-full min-w-0 rounded-xl border border-blue-300 bg-white px-3 py-3 text-base font-normal';
const control = 'min-h-11 px-2 text-sm font-semibold text-blue-700 hover:underline disabled:opacity-40';
const fullName = entry => entry.name || [entry.firstName, entry.lastName].join(' ');

function Candidate({ entry, editing = false }) {
  return entry.slug ? (
    <Link href={'/persons/' + encodeURIComponent(entry.slug)} prefetch={false} target={editing ? '_blank' : undefined}
      rel={editing ? 'noopener noreferrer' : undefined} className="font-semibold text-blue-700 underline underline-offset-4">
      {fullName(entry)}
    </Link>
  ) : <span>{fullName(entry)}</span>;
}

function PersonPicker({ organizationId, entries, add }) {
  const t = useTranslations('partyBallots');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await organizationAPI.ballotPeople(organizationId, term);
        if (active) {
          setResults(data);
          setStatus(data.length ? '' : 'noMatch');
        }
      } catch {
        if (active) setStatus('failed');
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [organizationId, query]);

  function search(value) {
    setQuery(value);
    setResults([]);
    setStatus(value.trim().length >= 2 ? 'loading' : '');
  }

  return (
    <div className="rounded-2xl bg-ivory p-4">
      <label className="block font-semibold">{t('search')}
        <input type="search" className={field} maxLength={100} value={query} onChange={event => search(event.target.value)} />
      </label>
      {status && <p role="status" className="mt-2 text-sm">{t(status)}</p>}
      {results.map(entry => (
        <div key={entry.personId} className="flex items-center justify-between gap-2 border-b border-brand-border">
          <Candidate entry={entry} editing />
          <button type="button" className={control} disabled={entries.some(item => item.personId === entry.personId)}
            onClick={() => { add(entry); search(''); }}>{t('add')}</button>
        </div>
      ))}
      <details className="mt-3">
        <summary className="cursor-pointer py-2 font-semibold text-blue-700">{t('new')}</summary>
        <p className="my-2 text-sm leading-6">{t('profileNotice')}</p>
        <form className="grid items-end gap-3 sm:grid-cols-2" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          add({ firstName: values.get('firstName').trim(), lastName: values.get('lastName').trim() });
          form.reset();
          search('');
        }}>
          {['firstName', 'lastName'].map(key => (
            <label key={key} className="min-w-0">{t(key)}
              <input name={key} autoComplete="off" className={field} required pattern=".*\S.*" maxLength={100} />
            </label>
          ))}
          <button className="btn-secondary justify-self-start">{t('add')}</button>
        </form>
      </details>
    </div>
  );
}

function Editor({ organizationId, district, ballot, saved, dirty, setDirty, saving, setSaving }) {
  const t = useTranslations('partyBallots');
  const [entries, setEntries] = useState(ballot?.draft ?? ballot?.published ?? []);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  function change(next) {
    setEntries(next);
    setDirty(true);
    setNotice('');
    setError('');
  }
  function move(index, offset) {
    const next = [...entries];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change(next);
  }
  async function save(action) {
    if (action !== 'draft' && !window.confirm(t(action === 'publish' ? 'confirmPublish' : 'confirmWithdraw', { district: district.label }))) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await organizationAPI.saveBallot(organizationId, district.id, {
        version: ballot?.version ?? 0, action,
        entries: entries.map(entry => entry.personId ? { personId: entry.personId } : entry),
      });
      setEntries(data.draft ?? data.published ?? []);
      saved(data);
      setDirty(false);
      setNotice({ publish: 'published', draft: 'saved', withdraw: 'withdrawn' }[action]);
    } catch (err) {
      setError(['conflict', 'invalid', 'unavailable', 'duplicate', 'denied'].includes(err.code) ? err.code : 'failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset disabled={saving} className="mt-6 min-w-0 space-y-4">
      <legend className="text-xl font-semibold">{t('editing')}</legend>
      <PersonPicker organizationId={organizationId} entries={entries} add={entry => change([...entries, entry])} />
      <ol className="divide-y divide-brand-border">
        {entries.map((entry, index) => (
          <li key={entry.personId || 'new-' + index} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <div className="break-words"><span className="mr-3 text-blue-600">{index + 1}.</span><Candidate entry={entry} editing /></div>
            <div className="flex">
              <button type="button" className={control} aria-label={t('up', { name: fullName(entry) })} disabled={!index} onClick={() => move(index, -1)}>↑</button>
              <button type="button" className={control} aria-label={t('down', { name: fullName(entry) })} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>↓</button>
              <button type="button" className={control} onClick={() => change(entries.filter((_, i) => i !== index))}>{t('remove')}</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary disabled:opacity-50" disabled={!dirty} onClick={() => save('draft')}>{t('save')}</button>
        <button type="button" className="btn-primary disabled:opacity-50" disabled={!entries.length || (!dirty && !ballot?.draft)} onClick={() => save('publish')}>{t('publish')}</button>
        {ballot?.publishedAt && <button type="button" className={control} disabled={dirty} onClick={() => save('withdraw')}>{t('withdraw')}</button>}
      </div>
      {error && <p role="alert" className="text-red-800">{t(error)}</p>}
      {notice && <p role="status">{t(notice)}</p>}
    </fieldset>
  );
}

export default function PartyBallots({ organizationId, canEdit }) {
  const t = useTranslations('partyBallots');
  const locale = useLocale();
  const [selected, setSelected] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const { data, loading, error, setData } = useAsyncData(
    async () => (await organizationAPI.getBallots(organizationId, canEdit)).data, [organizationId, canEdit],
  );
  if (loading) return <p role="status">{t('loading')}</p>;
  if (error || !data) return <p role="alert">{t('failed')}</p>;
  const districts = data.districts.map(d => ({ id: d.id, label: d.name_local || d.name }));
  const district = districts.find(d => String(d.id) === selected);
  const byDistrict = new Map(data.ballots.map(row => [row.districtId, row]));
  const ballot = byDistrict.get(district?.id);
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold">{t('title')}</h2>
      <p className="text-sm leading-6 text-blue-800">{t(canEdit ? 'manage' : 'public')}</p>
      {!districts.length ? <p>{t('empty')}</p> : (
        <label className="block max-w-lg font-semibold">{t('district')}
          <select className={field} disabled={saving} value={selected} onChange={event => {
            if (dirty && !window.confirm(t('discard'))) return;
            setDirty(false);
            setSelected(event.target.value);
          }}>
            <option value="">{t(canEdit ? 'select' : 'all')}</option>
            {districts.map(d => (
              <option key={d.id} value={d.id}>{d.label}{canEdit && byDistrict.get(d.id)?.draft ? ' · ' + t('draft') : byDistrict.get(d.id)?.publishedAt ? ' · ' + t('live') : ''}</option>
            ))}
          </select>
        </label>
      )}
      {canEdit && district && (
        <Editor key={district.id} {...{ organizationId, district, ballot, dirty, setDirty, saving, setSaving }}
          saved={row => setData({ ...data, ballots: [...data.ballots.filter(b => b.districtId !== district.id), row] })} />
      )}
      {(district ? [district] : districts).map(d => {
        const row = byDistrict.get(d.id);
        if (!row?.publishedAt) return null;
        return (
          <article key={d.id} className="rounded-2xl border border-brand-border p-5">
            <p className="text-sm text-copper">{t('live')} · {new Date(row.publishedAt).toLocaleDateString(locale)}</p>
            <h3 className="my-2 text-xl font-semibold">{d.label}</h3>
            <ol className="list-inside list-decimal space-y-2">
              {row.published.map(entry => <li key={entry.personId}><Candidate entry={entry} /></li>)}
            </ol>
          </article>
        );
      })}
    </section>
  );
}
