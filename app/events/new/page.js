import EventForm from '@/components/calendar/EventForm';
import { borrowerMeeting } from '@/lib/calendar/borrowerMeeting';
import { getTranslations } from 'next-intl/server';
import { privatePageMetadata } from '@/lib/route-metadata';

export const generateMetadata = privatePageMetadata('calendar.newEvent');

export default async function NewEventPage({ searchParams }) {
  const { locationId, category, agenda, date } = await searchParams;
  const t = await getTranslations('calendar');
  const draft = category === 'borrowers' ? borrowerMeeting(t, agenda) : null;
  const day = category === 'borrowers' && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : '';
  return <main className="mx-auto max-w-2xl px-4 py-8">
    <h1 className="mb-6 text-2xl font-bold">{t('newEvent')}</h1>
    <EventForm key={day + (draft?.title || '')} locationId={locationId} initialCategory={category} draft={draft} initialDay={day} />
  </main>;
}
