'use client';
import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { CameraIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { mediaAPI } from '@/lib/api';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';

export default function SuggestionPhotos({ photos = [], onChange, onBusyChange, disabled = false, quickReport = false }) {
  const t = useTranslations('localReport');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(event) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); onBusyChange?.(true); setError('');
    try {
      const result = await mediaAPI.upload(file, { usageType: 'shared', entityType: 'shared' });
      if (!result.success || !result.media) throw new Error(result.message || t('uploadError'));
      onChange([...photos, { id: result.media.id, url: result.media.variants?.articleCover?.url || result.media.url, kind: 'report', caption: '' }]);
    } catch (err) { setError(err.message || t('uploadError')); }
    finally { setBusy(false); onBusyChange?.(false); input.value = ''; }
  }
  if (!onChange && !photos.length) return null;
  if (quickReport) return (
    <fieldset disabled={disabled || busy} className="space-y-2">
      <legend className="font-semibold">{t('photos')} · {photos.length}/6</legend>
      {photos.length < 6 && <div className="grid grid-cols-2 gap-2">
        {['camera', 'gallery'].map(source => {
          const Icon = source === 'camera' ? CameraIcon : PhotoIcon;
          return <label key={source} className="relative flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border border-blue-200 bg-blue-50 p-2 text-center text-sm font-medium text-blue-900 focus-within:ring-2">
            <Icon className="h-6 w-6" aria-hidden="true" />
            {t(source)}
            <input type="file" accept={source === 'camera' ? 'image/*' : 'image/jpeg,image/png,image/webp,image/heic,image/heif'}
              capture={source === 'camera' ? 'environment' : undefined}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={upload} />
          </label>;
        })}
      </div>}
      {busy && <p role="status">{t('uploading')}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        {photos.map((photo, index) => <div key={photo.id}>
          <Image unoptimized src={photo.url} width={320} height={200} alt={t('photos')} className="h-28 w-full rounded-lg object-cover" />
          <button type="button" className="min-h-11 text-sm text-red-700" onClick={() => onChange(photos.filter((_, i) => i !== index))}>{t('remove')}</button>
        </div>)}
      </div>
    </fieldset>
  );
  return <section className="my-4 space-y-3" aria-label="Φωτογραφίες αναφοράς">
    <h2 className="font-semibold">Φωτογραφίες αναφοράς και αποκατάστασης</h2>
    <div className="grid gap-3 sm:grid-cols-2">{photos.map((photo, index) => <figure key={photo.id} className="space-y-2 rounded-lg border p-2">
      <ExpandablePhoto
        src={photo.url}
        name={photo.caption || (photo.kind === 'repair' ? 'Φωτογραφία αποκατάστασης' : 'Φωτογραφία προβλήματος')}
        className="w-full rounded"
      >
        <Image
          src={photo.url}
          alt=""
          width={800}
          height={440}
          sizes="(max-width: 768px) 100vw, 50vw"
          unoptimized={photo.url.startsWith('/uploads/')}
          className="h-44 w-full rounded object-cover"
        />
      </ExpandablePhoto>
      {onChange ? <fieldset disabled={disabled || busy} className="space-y-2">
        <label className="block text-sm">Στάδιο <select value={photo.kind} onChange={event => onChange(photos.map((item, i) => i === index ? { ...item, kind: event.target.value } : item))}><option value="report">Αναφορά</option><option value="repair">Αποκατάσταση</option></select></label>
        <input aria-label="Λεζάντα φωτογραφίας" value={photo.caption} maxLength={300} placeholder="Λεζάντα" className="w-full rounded border p-2 text-sm" onChange={event => onChange(photos.map((item, i) => i === index ? { ...item, caption: event.target.value } : item))} />
        <button type="button" className="text-sm text-red-700" onClick={() => onChange(photos.filter((_, i) => i !== index))}>Αφαίρεση φωτογραφίας</button>
      </fieldset> : <figcaption className="text-sm"><strong>{photo.kind === 'repair' ? 'Αποκατάσταση' : 'Αναφορά'}</strong>{photo.caption && ` — ${photo.caption}`}</figcaption>}
    </figure>)}</div>
    {onChange && <label className="block text-sm">{busy ? 'Μεταφόρτωση…' : `Προσθήκη φωτογραφίας (${photos.length}/6)`}<input className="mt-2 block w-full" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" disabled={disabled || busy || photos.length >= 6} onChange={upload} /></label>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}
