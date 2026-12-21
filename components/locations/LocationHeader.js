import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { MapPinIcon, PencilIcon, ShareIcon } from '@heroicons/react/24/outline';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';

const iconClass = 'inline-flex size-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900';

const TYPE_LABELS = { country: 'Χώρα', prefecture: 'Νομός / Περιφέρεια', municipality: 'Δήμος', electoral_district: 'Εκλογική περιφέρεια', international: 'Διεθνές' };

export default function LocationHeader({ location, imageError, setImageError, canManageLocations, onEdit, municipalityActions }) {
  const [shareState, setShareState] = useState('');
  const name = location.name_local || location.name;
  const isCyprusDistrict = location.type === 'prefecture' &&
    (location.parent?.slug === 'cyprus' || location.parent?.code === 'CY' || location.code?.startsWith('CY-'));
  const typeLabel = isCyprusDistrict ? 'Επαρχία' : location.slug === 'europe' ? 'Ήπειρος' : TYPE_LABELS[location.type];
  const population = location.population_override ?? location.population;
  const preliminaryGreekCensus = location.type === 'country' && (location.code === 'GR' || location.slug === 'greece') && Number(population) === 10432481;
  const image = location.imageUrl
    ? location.imageUrl + (location.imageUpdatedAt ? '?v=' + new Date(location.imageUpdatedAt).getTime() : '')
    : location.wikipedia_image_url;
  const share = async () => {
    try {
      const url = window.location.href;
      if (navigator.share) await navigator.share({ title: name, url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); setShareState('Ο σύνδεσμος αντιγράφηκε'); }
      else setShareState('Η κοινοποίηση δεν υποστηρίζεται');
    } catch (error) { if (error.name !== 'AbortError') setShareState('Αδυναμία κοινοποίησης'); }
  };
  return (
    <>
    <div className="flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex items-center gap-4 min-w-0">
        {image && !imageError && (
          <ExpandablePhoto src={image} name={name} className="rounded-2xl">
            <Image
              src={image}
              alt={name}
              width={192}
              height={192}
              // Uploaded photos are already processed by the backend.
              unoptimized={Boolean(location.imageUrl)}
              className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl object-cover"
              onError={() => setImageError(true)}
            />
          </ExpandablePhoto>
        )}
        {(!image || imageError) && <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-blue-100/70 text-blue-700"><MapPinIcon className="h-9 w-9" aria-hidden="true" /></div>}
        <div className="min-w-0">
          {!municipalityActions && <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-blue-700">Η τοπική σου κοινότητα</p>}
          <div className="flex flex-wrap items-center gap-x-1">
            <h1 className="min-w-0 text-2xl sm:text-4xl font-bold text-gray-950 break-words">{name}</h1>
            <div className="flex">
              {canManageLocations() && (
                <button type="button" onClick={onEdit} aria-label="Επεξεργασία τοποθεσίας" title="Επεξεργασία τοποθεσίας" className={iconClass}>
                  <PencilIcon className="size-4" aria-hidden="true" />
                </button>
              )}
              <button type="button" onClick={share} aria-label="Κοινοποίηση" title="Κοινοποίηση" className={iconClass}>
                <ShareIcon className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {shareState && <span role="status" className="text-xs text-gray-500">{shareState}</span>}
          <p className="mt-2 text-sm text-gray-500">{typeLabel || 'Περιοχή'}{population != null && ' · ' + new Intl.NumberFormat('el-GR').format(population) + ' κάτοικοι'}</p>
          {population != null && <p className="mt-1 text-xs text-gray-600">
            {preliminaryGreekCensus ? (
              <a className="underline" href="https://www.statistics.gr/documents/20181/17938086/APOTELESMATA_APOGRAFI_PLITHISMOU_IG.pdf/e557d7d8-e49b-f84f-ec98-192cb963e34e">ΕΛΣΤΑΤ · Απογραφή 2021 (προσωρινά στοιχεία)</a>
            ) : location.population_override != null ? (
              <>{location.populationReview?.sourceUrl
                ? <a className="underline" href={location.populationReview.sourceUrl}>Πηγή πληθυσμού</a>
                : 'Καταχώριση στην Απόφαση'}
                {location.populationReview?.reviewedAt && ` · Έλεγχος ${new Date(location.populationReview.reviewedAt).toLocaleDateString('el-GR')}`}</>
            ) : location.wikipedia_url ? (
              <><a className="underline" href={location.wikipedia_url}>Wikipedia</a>
                {location.wikipedia_data_updated_at && ` · Ανάκτηση ${new Date(location.wikipedia_data_updated_at).toLocaleDateString('el-GR')}`}</>
            ) : 'Χωρίς καταγεγραμμένη πηγή'}
          </p>}
        </div>
      </div>
      {municipalityActions || (
        <Link href={'/suggestions/new?locationId=' + location.id} className="self-start sm:self-auto rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Κάνε πρόταση</Link>
      )}
    </div>
    {location.description && (
      <details className="mt-5 border-t border-blue-100 pt-3"><summary className="cursor-pointer py-2 text-sm font-medium text-gray-600">Γνώρισε την περιοχή</summary><p className="mt-5 max-w-3xl whitespace-pre-wrap break-words text-sm leading-7 text-gray-700">{location.description}</p></details>
    )}
    </>
  );
}
