'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import Modal from '@/components/ui/Modal';
import NearbySuggestions from '@/components/suggestions/NearbySuggestions';
import SuggestionPhotos from '@/components/suggestions/SuggestionPhotos';
import { locationAPI } from '@/lib/api/locations';
import { suggestionAPI } from '@/lib/api/suggestions';
import { nearbyMunicipalities } from '@/lib/map-utils';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';

const input = 'mt-1 block min-h-11 w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-sm font-normal';

export default function MapReport({ point, area, onMove, onClose, onPublished }) {
  const t = useTranslations('homeMap');
  const m = useTranslations('mapExplorer');
  const locale = useLocale();
  const [towns, setTowns] = useState(null);
  const [retry, setRetry] = useState(0);
  const [town, setTown] = useState('');
  const [draft, setDraft] = useState({ title: '', body: '', mapIssueType: 'other', photos: [], hideCreator: false });
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const busy = sending || uploading;
  const name = place => (locale === 'el' && place.name_local) || place.name;
  const update = patch => setDraft(prev => ({ ...prev, ...patch }));

  useEffect(() => {
    let active = true;
    setTowns(null);
    locationAPI.getMapActivity({ municipalities: 'true' }).then(response => {
      if (!response.success) throw new Error();
      if (active) setTowns(response.locations);
    }).catch(() => { if (active) setTowns([]); });
    return () => { active = false; };
  }, [retry]);

  if (!point) return null;
  const nearby = nearbyMunicipalities(point, towns || []);
  const ordered = [...(towns || [])].sort((a, b) => name(a).localeCompare(name(b), locale));
  const options = places => places.map(place => <option key={place.id} value={place.id}>
    {name(place)}{place.parent ? ' · ' + name(place.parent) : ''}
  </option>);
  async function submit(event) {
    event.preventDefault();
    if (busy || !town) return;
    if (draft.title.trim().length < 5 || draft.body.trim().length < 10) return setError(t('lengthError'));
    setSending(true);
    setError('');
    try {
      const response = await suggestionAPI.create({
        ...draft, title: draft.title.trim(), body: draft.body.trim(), locationId: Number(town),
        type: 'problem', category: 'map_issue', visibility: 'public', voteRestriction: 'locals_only',
        mapLat: point.lat, mapLng: point.lng,
      });
      if (!response.success) throw new Error(response.message);
      if (response.pendingReview) {
        setPending(response.message);
        setSending(false);
        return;
      }
      onPublished(response.data);
    } catch (err) {
      setError(err.message || t('reportError'));
      setSending(false);
    }
  }

  if (pending) return <Modal isOpen title={m('report')} onClose={onClose}><p role="status">{pending}</p></Modal>;

  return <Modal isOpen title={m('report')} onClose={onClose} closeOnBackdrop={false} closeOnEscape={!busy} showCloseButton={!busy}>
    <form onSubmit={submit} className="space-y-4 text-sm">
      <div className="rounded-xl bg-ivory p-3">
        <p>{t('publicPin')}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono">{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</span>
          <button type="button" className="font-semibold text-copper underline" disabled={busy}
            onClick={() => { setTown(''); onMove(); }}>{t('move')}</button>
        </div>
      </div>
      <NearbySuggestions lat={point.lat} lng={point.lng} />
      <label className="block font-semibold">{t('municipality')}
        <select required disabled={busy || !towns?.length} className={input} value={town} onChange={event => setTown(event.target.value)}>
          <option value="">{t('confirmTown')}</option>
          {nearby.length > 0 && <optgroup label={t('nearby')}>{options(nearby)}</optgroup>}
          {options(ordered.filter(place => !nearby.includes(place)))}
        </select>
      </label>
      {towns?.length === 0 && <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>{t('error')} {m('retry')}</button>}
      {area?.type === 'municipality' && town && Number(town) !== area.id && <p role="status">{t('differentTown')}</p>}
      <label className="block font-semibold">{m('category')}
        <select className={input} value={draft.mapIssueType} disabled={busy} onChange={event => update({ mapIssueType: event.target.value })}>
          {MAP_ISSUE_TYPES.map(({ value }) => <option key={value} value={value}>{m('types.' + value)}</option>)}
        </select>
      </label>
      <label className="block font-semibold">{t('reportTitle')}
        <input required minLength={5} maxLength={200} disabled={sending} className={input} value={draft.title} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="block font-semibold">{t('reportBody')}
        <textarea required minLength={10} maxLength={10000} disabled={sending} rows={4} className={input} value={draft.body} onChange={event => update({ body: event.target.value })} />
      </label>
      <SuggestionPhotos photos={draft.photos} onChange={photos => update({ photos })} onBusyChange={setUploading} disabled={sending} />
      <label className="flex items-center gap-2"><input type="checkbox" disabled={sending} checked={draft.hideCreator} onChange={event => update({ hideCreator: event.target.checked })} />{t('hideName')}</label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button type="submit" className="min-h-11 w-full rounded-xl bg-copper px-4 font-semibold text-white disabled:opacity-50" disabled={busy || !town}>{t('publish')}</button>
    </form>
  </Modal>;
}
