import CalendarView from '@/components/calendar/CalendarView';
import { localDateTime } from '@/lib/calendar/dates';
import { publicPageMetadata } from '@/lib/route-metadata';

export const generateMetadata = publicPageMetadata('calendar.title', 'calendar.intro', '/calendar');

export default function CalendarPage() {
  const initialToday = localDateTime(Date.now(), 'Europe/Athens').slice(0, 10);
  return <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10"><CalendarView initialToday={initialToday} /></div>;
}
