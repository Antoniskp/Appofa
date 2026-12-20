'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/ui/Modal';
import filterOptions from '@/config/mapFilters.json';
import { ACTIVITY_LAYERS, MAP_DEFAULTS_KEY, mapOptions, mapOptionParams } from '@/lib/map-layers';

export default function MapOptions({ layers, filters, tile, onApply, onClose }) {
  const t = useTranslations('homeMap');
  const m = useTranslations('mapExplorer');
  const [selected, setSelected] = useState(layers);
  const [draft, setDraft] = useState(filters);
  const [remember, setRemember] = useState(false);
  const [notice, setNotice] = useState('');
  const political = selected.includes('parliamentarians');
  function toggle(kind) {
    if (kind === 'parliamentarians' || political) setSelected([kind]);
    else if (!selected.includes(kind)) setSelected([...selected, kind]);
    else if (selected.length > 1) setSelected(selected.filter(value => value !== kind));
  }
  function apply() {
    const next = mapOptions(mapOptionParams(selected, draft));
    if (remember) {
      try {
        const params = mapOptionParams(next.layers, next.filters);
        params.set('tile', tile);
        localStorage.setItem(MAP_DEFAULTS_KEY, params.toString());
      } catch {
        setNotice('storageError');
        setRemember(false);
        return;
      }
    }
    onApply(next);
  }
  function field(key, label, all, format) {
    return <label className="block text-xs font-semibold text-gray-700">{label}
      <select className="mt-1 min-h-11 w-full rounded-lg border border-brand-border bg-white px-2 text-sm font-normal"
        value={draft[key] || ''} onChange={event => setDraft({ ...draft, [key]: event.target.value })}>
        <option value="">{all}</option>
        {filterOptions[key].map(value => <option key={value} value={value}>{format(value)}</option>)}
      </select>
    </label>;
  }
  return <Modal isOpen title={t('options')} onClose={onClose} footer={
    <div className="flex items-center justify-between gap-2">
      <button type="button" className="min-h-11 text-sm font-semibold text-copper" onClick={() => setDraft({})}>{m('clearFilters')}</button>
      <button type="button" className="min-h-11 rounded-xl bg-charcoal px-5 text-sm font-semibold text-white" onClick={apply}>{t('apply')}</button>
    </div>}>
    <p className="mb-3 text-sm text-gray-600">{t('combine')}</p>
    <div className="grid grid-cols-2 gap-2">
      {[...ACTIVITY_LAYERS, 'parliamentarians'].map(kind => <label key={kind}
        className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium ${selected.includes(kind) ? 'border-copper bg-ivory text-copper' : 'border-brand-border'} ${kind === 'parliamentarians' ? 'col-span-2' : ''}`}>
        <input type="checkbox" checked={selected.includes(kind)} disabled={selected.length === 1 && selected.includes(kind)}
          className="h-4 w-4 shrink-0 accent-copper" onChange={() => toggle(kind)} />
        {t(kind === 'parliamentarians' ? 'political' : kind)}
      </label>)}
    </div>
    <div className="my-4 grid gap-3 sm:grid-cols-2">
      {selected.includes('issues') && <>
        {field('issueType', m('category'), m('allCategories'), value => m('types.' + value))}
        {field('issueStatus', m('status'), t('activeIssues'), value => m('statuses.' + value))}
      </>}
      {selected.includes('cameras') && field('camera', t('cameraState'), t('allCameras'), value => t(value))}
      {(selected.includes('issues') || selected.includes('news') || selected.includes('videos')) && field('days', t('published'), m('allDates'), days => m('lastDays', { days: Number(days) }))}
      {(selected.includes('polls') || selected.includes('events')) && field('within', t('upcoming'), m('allDates'), days => t('nextDays', { days: Number(days) }))}
    </div>
    <label className="flex items-center gap-2 border-t border-brand-border pt-4 text-sm">
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-copper" checked={remember} onChange={event => setRemember(event.target.checked)} />
      {t('saveDefaults')}
    </label>
    <button type="button" className="mt-2 text-xs text-copper underline" onClick={() => {
      try { localStorage.removeItem(MAP_DEFAULTS_KEY); setRemember(false); setNotice('forgotten'); }
      catch { setNotice('storageError'); }
    }}>{t('forget')}</button>
    {notice && <p role="status" className="mt-2 text-sm">{t(notice)}</p>}
  </Modal>;
}
