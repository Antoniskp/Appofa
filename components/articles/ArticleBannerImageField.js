'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PhotoIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import FormInput from '@/components/ui/FormInput';
import Modal from '@/components/ui/Modal';
import { mediaAPI } from '@/lib/api';
import { cropFile, inspectCover, safeCoverUrl } from '@/lib/utils/coverImage';
import CoverLibrary, { coverUrl } from './CoverLibrary';

const button = 'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50 ';
const primary = button + 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800';
const secondary = button + 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50';
const initialCrop = { x: 50, y: 50, zoom: 1 };

function ImageStatus({ info, credit }) {
  const t = useTranslations('articles');
  if (!info) return <p role="status">{t('media_loading_button')}</p>;
  if (info.failed) return <p role="alert" className="text-red-700">{t('cover_failed')}</p>;
  return (
    <div role="status" className="space-y-1 text-sm text-amber-800">
      <p className="text-gray-600">{info.width} × {info.height} px
        {!info.low && !info.clipped && <span className="text-emerald-700"> · ✓ {t('cover_good')}</span>}
      </p>
      {['low', 'clipped', 'band', 'restricted'].map(key => info[key] && <p key={key}>⚠ {t('cover_' + key)}</p>)}
      {!credit?.trim() && <p>⚠ {t('cover_missing')}</p>}
    </div>
  );
}

export default function ArticleBannerImageField({ value, coverImageId, altText, caption, credit, onChange, onSelect, canManageMedia }) {
  const t = useTranslations('articles');
  const input = useRef(null);
  const image = useRef(null);
  const details = useRef(null);
  const [dialog, setDialog] = useState('');
  const [candidate, setCandidate] = useState(null);
  const [uploadedId, setUploadedId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [check, setCheck] = useState(null);
  const [crop, setCrop] = useState(initialCrop);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [drag, setDrag] = useState(false);
  const [revision, setRevision] = useState(0);
  const src = safeCoverUrl(value);
  const info = !src ? { failed: true } : check?.src === src ? check : null;
  const url = coverUrl(candidate);
  const cropping = dialog === 'crop';
  const library = dialog === 'library';
  const previewAsset = asset => {
    setCandidate(asset);
    if (!asset || !candidate || coverUrl(asset) !== coverUrl(candidate)) setPreview(null);
  };
  const open = mode => {
    setUploadedId(null);
    setDialog(mode);
    setError(false);
    setCrop(initialCrop);
    previewAsset(mode === 'url' && !coverImageId && value ? { url: value } : null);
  };
  const apply = asset => {
    const same = asset && (asset.id ? String(asset.id) === coverImageId : coverUrl(asset) === src);
    if (!same) onSelect({
      bannerImageUrl: coverUrl(asset), coverImageId: asset?.id ? String(asset.id) : '',
      bannerImageAltText: asset?.altText || '', bannerImageCaption: asset?.caption || '', bannerImageCredit: asset?.credit || '',
    });
    open('');
  };

  const confirmSelection = async () => {
    if (!uploadedId || candidate.id !== uploadedId) return apply(candidate);
    setBusy(true);
    try {
      const { altText, caption, credit } = candidate;
      if (altText || caption || credit) {
        await mediaAPI.update(uploadedId, { altText, caption, credit });
      }
      apply(candidate);
    } catch {
      setError('metadata');
    } finally {
      setBusy(false);
    }
  };

  const upload = async file => {
    if (!canManageMedia || busy || (!file && !cropping)) return;
    setBusy(true);
    setError(false);
    try {
      const metadata = cropping ? { altText, caption, credit } : {};
      const response = await mediaAPI.uploadArticleImage(cropping ? await cropFile(image.current, crop) : file, metadata);
      if (!coverUrl(response.media)) throw new Error('Missing cover');
      if (cropping) apply({ ...response.media, ...metadata });
      else {
        setUploadedId(response.media.id);
        setDialog('library');
        previewAsset(response.media);
        setRevision(n => n + 1);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const dropProps = canManageMedia && !cropping ? {
    onDragOver: event => { event.preventDefault(); setDrag(true); },
    onDragLeave: () => setDrag(false),
    onDrop: event => {
      event.preventDefault();
      setDrag(false);
      upload(event.dataTransfer.files[0]);
    },
    onPaste: event => {
      const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'));
      if (file) { event.preventDefault(); upload(file); }
    },
  } : {};
  const uploadButton = canManageMedia && (
    <button type="button" className={secondary} disabled={busy} onClick={() => input.current.click()}>
      <ArrowUpTrayIcon className="size-4" />{t(busy ? 'media_uploading_button' : 'media_upload_button')}
    </button>
  );
  const failure = error && <p role="alert" className="text-sm text-red-700">{t(error === 'metadata' ? 'cover_metadata_error' : 'cover_error')}</p>;
  const actions = (
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" disabled={busy} className={primary} onClick={() => open(canManageMedia ? 'library' : 'url')}>
        <PhotoIcon className="size-5" />{t(value ? 'cover_change' : 'cover_choose')}
      </button>
      {!value && uploadButton}
    </div>
  );

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <h3 className="font-semibold text-gray-900">{t('cover_title')}</h3>
      <input type="hidden" name="coverImageId" value={coverImageId || ''} readOnly />
      {canManageMedia && <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        onChange={event => { upload(event.target.files[0]); event.target.value = ''; }} />}
      {!value ? (
        <div {...dropProps} className={`space-y-3 rounded-xl border-2 border-dashed px-3 py-7 text-center ${drag ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50'}`}>
          {actions}
          {canManageMedia && <p className="text-gray-600">{t('cover_drop')}</p>}
          <p className="text-xs text-gray-500">16:9 · 1600 × 900 px</p>
        </div>
      ) : (
        <>
          {src && <button type="button" className="block w-full overflow-hidden rounded-lg bg-gray-100" aria-label={t('cover_full')}
            onClick={() => open('full')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={src} ref={image} src={src} alt={altText || t('cover_title')} className="aspect-video w-full object-cover"
              onLoad={event => setCheck({ src, ...inspectCover(event.currentTarget) })} onError={() => setCheck({ src, failed: true })} />
          </button>}
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            {canManageMedia && <button type="button" className={secondary} disabled={!info?.width || info.restricted} onClick={() => open('crop')}>{t('cover_crop')}</button>}
            <button type="button" className={button + 'border-transparent text-red-700 hover:bg-red-50'} onClick={() => apply(null)}>{t('cover_remove')}</button>
          </div>
          <ImageStatus info={info} credit={credit} />
          <FormInput name="bannerImageAltText" label={t('media_alt_label')} maxLength={255} value={altText} onChange={onChange} />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormInput name="bannerImageCaption" label={t('media_caption_label')} maxLength={500} value={caption} onChange={onChange} />
            <FormInput name="bannerImageCredit" label={t('media_credit_label')} maxLength={255} value={credit} onChange={onChange} />
          </div>
          <p className="text-xs text-gray-500">{t('cover_local')}</p>
        </>
      )}
      {!dialog && failure}
      <Modal isOpen={!!dialog} size={library || dialog === 'full' ? 'full' : 'xl'}
        title={dialog ? t('cover_' + dialog) : ''} onClose={() => open('')} closeOnEscape={!busy} closeOnBackdrop={!busy} showCloseButton={!busy}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => open('')}>{t('cover_close')}</button>
          {cropping && <button type="button" className={primary} disabled={busy} onClick={() => upload()}>{t(busy ? 'media_uploading_button' : 'cover_copy')}</button>}
          {(library || dialog === 'url') && <button type="button" className={primary} disabled={busy || !preview?.width} onClick={confirmSelection}>{t('cover_use')}</button>}
        </div>}>
        {failure}
        {dialog === 'full' && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} className="mx-auto max-h-[75vh] max-w-full object-contain" alt={altText || t('cover_title')} />
        )}
        {cropping && <>
          <div className="aspect-video overflow-hidden rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={altText || t('cover_title')} className="size-full object-cover"
              style={{ objectPosition: `${crop.x}% ${crop.y}%`, transformOrigin: `${crop.x}% ${crop.y}%`, transform: `scale(${crop.zoom})` }} />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {['zoom', 'x', 'y'].map(key => <label key={key}>{t('cover_' + key)}
              <input type="range" className="block w-full" min={key === 'zoom' ? 1 : 0} max={key === 'zoom' ? 4 : 100}
                step={key === 'zoom' ? 0.05 : 1} value={crop[key]} onChange={e => setCrop({ ...crop, [key]: Number(e.target.value) })} />
            </label>)}
          </div>
        </>}
        {(library || dialog === 'url') && <div {...dropProps} className={drag ? 'ring-2 ring-blue-500' : ''}>
          {canManageMedia && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-gray-600">
            <button type="button" className={library ? primary : secondary} disabled={busy} onClick={() => open('library')}>{t('cover_library')}</button>
            <button type="button" className={library ? secondary : primary} disabled={busy} onClick={() => open('url')}>{t('cover_url')}</button>
            {uploadButton}
            {t('cover_drop')}
          </div>}
          <div className={library ? 'grid gap-5 lg:grid-cols-[3fr_2fr]' : 'space-y-4'}>
            {library ? <CoverLibrary key={revision} selectedId={coverImageId} candidate={candidate} onPreview={asset => {
                previewAsset(asset);
                details.current?.scrollIntoView?.({ block: 'nearest' });
              }} />
              : <FormInput name="bannerImageUrl" label={t('form_banner_url_label')} placeholder={t('form_banner_url_placeholder')}
                value={candidate?.url || ''} maxLength={255} onChange={e => previewAsset({ url: e.target.value })} />}
            <aside ref={details} className="min-w-0 space-y-3 rounded-xl bg-gray-50 p-4 text-sm text-gray-700 [overflow-wrap:anywhere] max-lg:order-first lg:self-start">
              {url ? <>
                <a href={url} target="_blank" rel="noopener noreferrer" title={t('cover_full')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img key={url} src={url} className="mx-auto max-h-[50vh] w-full cursor-zoom-in object-contain" alt={candidate.altText || t('cover_full')}
                    onLoad={e => setPreview(inspectCover(e.currentTarget))} onError={() => setPreview({ failed: true })} />
                </a>
                <p className="font-medium">{candidate.originalName} {candidate.size > 0 && ' · ' + Math.ceil(candidate.size / 1024) + ' KB'}</p>
                <ImageStatus info={preview} credit={candidate.credit} />
                {uploadedId && uploadedId === candidate.id ? (
                  <fieldset disabled={busy} className="space-y-2">
                    <legend>{t('cover_defaults')}</legend>
                    {['altText', 'caption', 'credit'].map(key => (
                      <FormInput key={key} name={'library-' + key} label={t('media_' + (key === 'altText' ? 'alt' : key) + '_label')}
                        maxLength={key === 'caption' ? 500 : 255} value={candidate[key] || ''}
                        onChange={event => setCandidate({ ...candidate, [key]: event.target.value })} />
                    ))}
                  </fieldset>
                ) : <>
                  {candidate.caption && <p>{candidate.caption}</p>}
                  {candidate.credit && <p>© {candidate.credit}</p>}
                </>}
              </> : <p>{t(candidate?.url ? 'cover_failed' : 'cover_hint')}</p>}
            </aside>
          </div>
        </div>}
      </Modal>
    </section>
  );
}
