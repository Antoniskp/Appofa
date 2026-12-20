import { publicPageMetadata } from '@/lib/route-metadata';
import BorrowerHub from './BorrowerHub';
import LoanGuide from './LoanGuide';
import MeetingPlanner from './MeetingPlanner';
import CalendarView from '@/components/calendar/CalendarView';
import { localDateTime } from '@/lib/calendar/dates';
import { getTranslations } from 'next-intl/server';

export const generateMetadata = publicPageMetadata('borrowerHub.title', 'borrowerHub.intro', '/funds');

export default async function FundsPage() {
  const t = await getTranslations('calendar');
  const today = localDateTime(Date.now(), 'Europe/Athens').slice(0, 10);
  return (
    <BorrowerHub guide={<LoanGuide />} calendarTitle={t('borrowerCalendar')} planner={<MeetingPlanner />} plannerTitle={t('planMeeting')}>
      <section id="calendar" className="scroll-mt-24 border-t border-brand-border pt-7">
        <CalendarView initialToday={today} fixedCategory="borrowers"
          title={t('borrowerCalendar')} intro={t('borrowerIntro')} />
      </section>
    </BorrowerHub>
  );
}
