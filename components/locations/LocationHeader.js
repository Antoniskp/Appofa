import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { MapPinIcon, PencilIcon } from '@heroicons/react/24/outline';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import { TIKTOK_CREATOR_LOCATION_TYPES } from '@/config/tiktokCreators';

const TYPE_LABELS = { country: 'Χώρα', prefecture: 'Νομός / Περιφέρεια', municipality: 'Δήμος', electoral_district: 'Εκλογική περιφέρεια', international: 'Διεθνές' };

export default function LocationHeader({ location, imageError, setImageError, canManageLocations, onEdit, municipalityActions }) {
  const tMunicipality = useTranslations('municipality');
  const name = location.name_local || location.name;
  const image = location.imageUrl
    ? location.imageUrl + (location.imageUpdatedAt ? '?v=' + new Date(location.imageUpdatedAt).getTime() : '')
    : location.wikipedia_image_url;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {image && !imageError ? (
          <ExpandablePhoto src={image} name={name} className="shrink-0 rounded-xl">
            <Image src={image} alt={name} width={128} height={128} unoptimized={Boolean(location.imageUrl)}
              className="h-14 w-14 rounded-xl object-cover sm:h-16 sm:w-16" onError={() => setImageError(true)} />
          </ExpandablePhoto>
        ) : <MapPinIcon className="h-7 w-7 shrink-0 text-copper" aria-hidden="true" />}
        <div className="min-w-0">
          {location.parent && location.parent.type !== 'international' &&
            <Link href={`/locations/${location.parent.slug || location.parent.id}`} className="text-sm text-copper hover:underline">{location.parent.name_local || location.parent.name}</Link>}
          <h1 className="break-words text-2xl font-bold text-charcoal sm:text-3xl">{name}</h1>
        </div>
        {canManageLocations() && <button type="button" onClick={onEdit} aria-label="Επεξεργασία τοποθεσίας" className="p-3 text-gray-600"><PencilIcon className="h-5 w-5" /></button>}
      </div>
      {municipalityActions || <Link href={'/suggestions/new?locationId=' + location.id} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-copper px-4 font-semibold text-white">{tMunicipality('propose')}</Link>}
    </div>
  );
}

export function LocationDetails({ location }) {
  const t = useTranslations('locationImprovements');
  const tCreators = useTranslations('tiktokCreators');
  const [shareState, setShareState] = useState('');
  const name = location.name_local || location.name;
  const population = location.population_override ?? location.population;
  const preliminaryGreekCensus = location.type === 'country' && (location.code === 'GR' || location.slug === 'greece') && Number(population) === 10432481;
  const share = async () => {
    try {
      const url = window.location.href;
      if (navigator.share) await navigator.share({ title: name, url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); setShareState('Ο σύνδεσμος αντιγράφηκε'); }
      else setShareState('Η κοινοποίηση δεν υποστηρίζεται');
    } catch (error) { if (error.name !== 'AbortError') setShareState('Αδυναμία κοινοποίησης'); }
  };
  return (
    <div className="space-y-3">
      <p className="mt-2 text-sm text-gray-500">{TYPE_LABELS[location.type] || 'Περιοχή'}{population != null && ' · ' + new Intl.NumberFormat('el-GR').format(population) + ' κάτοικοι'}</p>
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
      {location.description && <p className="whitespace-pre-wrap break-words leading-7 text-gray-700">{location.description}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {TIKTOK_CREATOR_LOCATION_TYPES.includes(location.type) && <Link href={`/creators?locationId=${location.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">{tCreators('title')}</Link>}
        <Link href={`/locations/${location.slug || location.id}/improve`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><PencilIcon className="h-4 w-4" aria-hidden="true" />{t('improve')}</Link>
        <button type="button" onClick={share} className="text-sm text-gray-600 hover:text-gray-950">Κοινοποίηση</button>
        {shareState && <span role="status" className="text-xs text-gray-500">{shareState}</span>}
      </div>
    </div>
  );
}
