'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import options from '@/lib/municipalProjectOptions.json';

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-base font-normal text-slate-950';

export default function ProjectEditor({ location, project, onCancel, onSaved }) {
  const t = useTranslations('municipality.tracker');
  const current = project?.current || { authority: location.name_local || location.name };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [studies, setStudies] = useState(() => current.studies || []);

  async function save(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.studies = studies;
    data.isPublished = Boolean(data.isPublished);
    data.revision = project?.revision;
    for (const field of options.amounts) data[field] = data[field] === '' ? null : Number(data[field]);
    setSaving(true);
    setError('');
    try {
      const path = '/api/locations/' + location.id + '/projects';
      const result = await apiRequest(project ? path + '/' + project.id : path, {
        method: project ? 'PUT' : 'POST', body: JSON.stringify(data),
      });
      onSaved(result.project, result.opinions);
    } catch (err) {
      setError(err.status === 409 ? t('conflict') : err.message);
      setSaving(false);
    }
  }

  function field(name, props = {}) {
    const { multiline, ...attributes } = props;
    const Control = multiline ? 'textarea' : 'input';
    const fresh = project?.isPublished && ['note', 'date'].includes(name);
    return <label key={name} className={multiline ? 'sm:col-span-2' : 'min-w-0'}>
      {t(name)}{options.amounts.includes(name) && ' (€)'}{props.required && ' *'}
      <Control className={input} name={name} defaultValue={fresh ? '' : current[name] ?? ''} {...attributes} />
    </label>;
  }
  function select(name) {
    return <label>{t(name)}
      <select className={input} name={name} defaultValue={current[name]}>
        {options[name].map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select>
    </label>;
  }
  return <form onSubmit={save} className="my-4 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm font-medium sm:grid-cols-2">
    {field('title', { required: true, maxLength: 200 })}
    {field('authority', { required: true, maxLength: 200 })}
    {select('kind')}{select('category')}
    {field('description', { multiline: true, maxLength: 3000 })}
    {select('status')}{field('funding', { maxLength: 300 })}
    {options.amounts.map(name => field(name, { type: 'number', min: 0, max: 999999999999.99, step: '0.01' }))}
    {field('milestone', { maxLength: 300 })}
    {field('target', { placeholder: '2027 / 2027-02 / 2027-02-28', pattern: '[0-9]{4}(-[0-9]{2}){0,2}' })}
    <fieldset disabled={saving} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:col-span-2">
      <legend className="px-1 text-base font-semibold">{t('studies')}</legend>
      <p className="font-normal text-slate-600">{t('studiesHint')}</p>
      {studies.map((item, index) => {
        const bind = key => ({
          value: item[key] ?? '',
          onChange: event => setStudies(studies.map((row, i) =>
            i === index ? { ...row, [key]: event.target.value } : row)),
        });
        return <fieldset key={index} className="grid min-w-0 gap-3 border-t border-slate-200 pt-2 sm:grid-cols-2">
          <legend className="pr-2 text-slate-600">{t('studyLink')} {index + 1}</legend>
          <label>{t('title')} *<input className={input} required maxLength={200} {...bind('title')} /></label>
          <label>{t('documentType')}
            <select className={input} {...bind('type')}>
              {options.studyTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
            </select>
          </label>
          <label className="sm:col-span-2">URL *
            <input className={input} type="url" required pattern="https://.+" maxLength={2048} placeholder="https://" {...bind('url')} />
          </label>
          <label>{t('source')}<input className={input} maxLength={200} {...bind('source')} /></label>
          <label>{t('description')}<textarea className={input} maxLength={600} {...bind('description')} /></label>
          <button type="button" className="justify-self-start text-red-700 underline"
            onClick={() => setStudies(studies.filter((_, i) => i !== index))}>{t('removeStudy')}</button>
        </fieldset>;
      })}
      <button type="button" disabled={studies.length >= options.maxStudies}
        className="rounded-lg border border-blue-200 px-3 py-2 text-blue-700 disabled:opacity-50"
        onClick={() => setStudies([...studies, { type: 'study' }])}>+ {t('addStudy')}</button>
    </fieldset>
    {field('note', { required: true, multiline: true, maxLength: 1500 })}
    {field('date', { required: true, type: 'date' })}{select('evidence')}
    {field('source', { required: true, maxLength: 200 })}
    {field('url', { required: true, type: 'url', pattern: 'https://.+', placeholder: 'https://', maxLength: 2048 })}
    <p className="text-slate-600 sm:col-span-2">{t('hint')}</p>
    <label className="flex items-center gap-2">
      <input type="checkbox" className="size-5" name="isPublished" defaultChecked={project?.isPublished} />
      {t('visible')}
    </label>
    <div className="flex justify-end gap-4">
      <button type="button" disabled={saving} onClick={onCancel}>{t('cancel')}</button>
      <button disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{t('save')}</button>
    </div>
    {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
  </form>;
}
