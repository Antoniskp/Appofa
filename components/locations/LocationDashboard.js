'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { currentLocationAnnouncements } from '@/lib/utils/locationActivity';
import { calendarAPI } from '@/lib/api/calendar';
import LocationActionSummary from './LocationActionSummary';

export default function LocationDashboard({ location, sections = [], scoped = false, ...feed }) {
  const t = useTranslations('municipality');
  const [agenda, setAgenda] = useState({ locationId: null, loading: true, entries: [], error: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!location?.id || scoped) return;
    let current = true;
    setAgenda({ locationId: location.id, loading: true, entries: [], error: false });
    const now = Date.now();
    calendarAPI.list({ locationId: location.id, view: 'public', period: 'upcoming', page: 1,
      start: new Date(now).toISOString(), end: new Date(now + 30 * 86400000).toISOString(),
    }).then(result => {
      if (result.success === false) throw new Error('Calendar unavailable');
      if (current) setAgenda({ locationId: location.id, loading: false, entries: result.data || [], error: false });
    }).catch(() => {
      if (current) setAgenda({ locationId: location.id, loading: false, entries: [], error: true });
    });
    return () => { current = false; };
  }, [location?.id, retry, scoped]);

  if (!location?.id || scoped) return <LocationActionSummary location={location} {...feed} embedded />;
  const pending = agenda.loading || agenda.locationId !== location.id;
  const notices = currentLocationAnnouncements(sections.flatMap(section =>
    section.isPublished && section.type === 'announcements' ? section.content?.items || [] : []
  ));
  return <>
    <LocationActionSummary location={location} {...feed} embedded notices={notices}
      events={pending ? [] : agenda.entries.filter(event => event.status !== 'cancelled')}
      pending={pending} unavailable={agenda.error} />
    {!pending && agenda.error && <div role="status" className="text-sm text-gray-700">
      {t('calendarError')} <button type="button" className="min-h-11 font-semibold text-copper" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>
    </div>}
    <Link href={`/locations/${location.slug || location.id}?tab=events#location-content`} className="inline-flex min-h-11 items-center text-sm font-semibold text-copper hover:underline">{t('calendar')} →</Link>
  </>;
}
