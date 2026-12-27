import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, MapPinIcon } from '@heroicons/react/24/outline';

function PlaceImage({ src }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-ivory text-copper">
      {src && !failed
        ? <Image src={src} alt="" fill unoptimized className="object-cover" onError={() => setFailed(true)} />
        : <MapPinIcon aria-hidden="true" className="h-7 w-7" />}
    </span>
  );
}

export default function ActiveLocations({ locations = [] }) {
  const t = useTranslations('home');
  const locale = useLocale();
  if (!locations.length) return null;
  return (
    <section aria-labelledby="active-places">
      <h3 id="active-places" className="font-serif text-2xl font-bold text-charcoal">{t('active_places')}</h3>
      <p className="mt-1 text-sm text-gray-600">{t('active_places_description')}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {locations.map(place => (
          <Link key={place.id} href={`/locations/${place.slug}`}
            className="group flex items-center gap-3 rounded-2xl border border-brand-border bg-white p-3 transition hover:border-copper hover:shadow-sm focus-visible:outline-copper">
            <PlaceImage src={place.imageUrl} />
            <span className="min-w-0">
              <span className="block break-words text-lg font-bold text-charcoal">{(locale === 'el' && place.name_local) || place.name}</span>
              <span className="text-sm text-gray-600">{t('open_topics', { count: place.topicCount })}</span>
            </span>
            <ArrowRightIcon aria-hidden="true" className="ml-auto h-5 w-5 shrink-0 text-copper transition-transform group-hover:translate-x-1" />
          </Link>
        ))}
      </div>
    </section>
  );
}
