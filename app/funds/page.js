import { publicPageMetadata } from '@/lib/route-metadata';
import BorrowerHub from './BorrowerHub';
import LoanGuide from './LoanGuide';
import MeetingPlanner from './MeetingPlanner';
import CalendarView from '@/components/calendar/CalendarView';
import { localDateTime } from '@/lib/calendar/dates';
import { MagnifyingGlassIcon, ScaleIcon, CalculatorIcon, DocumentArrowDownIcon, UserGroupIcon, CalendarDaysIcon } from '@heroicons/react/24/outline';
import sources from '@/lib/borrowers/sources.json';
import { getLocale, getTranslations } from 'next-intl/server';

export const generateMetadata = publicPageMetadata('borrowerHub.title', 'borrowerHub.intro', '/funds');

export default async function FundsPage() {
  const t = await getTranslations('calendar');
  const hub = await getTranslations('borrowerHub');
  const locale = await getLocale();
  const { default: guide } = await import(`../../messages/loans/${locale}.json`);
  const actions = [
    ['trace', guide.trace, MagnifyingGlassIcon], ['rights', hub('rightsLink'), ScaleIcon],
    ['compare', hub('compare'), CalculatorIcon], ['letters', hub('templates'), DocumentArrowDownIcon],
    ['groups', hub('joinGroup'), UserGroupIcon], ['calendar', hub('find'), CalendarDaysIcon],
  ];
  const links = [
    ['sales', guide.sales], ['trace', guide.trace], ['groups', hub('groups')], ['calculator', hub('calc')],
    ['compare', hub('compare')], ['letters', hub('templates')], ['court', guide.library.title],
    ['help', guide.help], ['organize', t('planMeeting')], ['calendar', t('borrowerCalendar')], ['observatory', hub('observatory')],
  ];
  const intro = <>
    <header className="rounded-3xl bg-[#163d38] p-5 text-white sm:p-8">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{hub('title')}</h1>
      <p className="mt-2 max-w-3xl text-teal-50">{hub('intro')}</p>
      <aside className="my-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        {guide.urgent} <a className="font-bold underline" href="#help">{guide.help}</a> ·{' '}
        <a className="underline" href={sources.track} target="_blank" rel="noreferrer">{guide.track} ↗</a>
      </aside>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
        {actions.map(([id, label, Icon]) => <a key={id} href={'#' + id}
          className="flex flex-col gap-2 rounded-xl bg-white p-3 text-sm font-bold text-teal-950 hover:bg-teal-100 sm:flex-row sm:items-center sm:p-4 sm:text-base">
          <Icon className="size-6 shrink-0 text-teal-700" />{label}
        </a>)}
      </div>
    </header>
    <nav aria-label={guide.guide} className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-white py-2 shadow-sm">
      {links.map(([id, label]) => <a key={id} href={'#' + id}
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-teal-800 px-4 text-sm font-semibold text-teal-950 hover:bg-teal-50">{label}</a>)}
    </nav>
  </>;
  const today = localDateTime(Date.now(), 'Europe/Athens').slice(0, 10);
  return (
    <BorrowerHub intro={intro} guide={<LoanGuide />} planner={<MeetingPlanner />}>
      <section id="calendar" className="scroll-mt-36 border-t border-brand-border pt-7">
        <CalendarView initialToday={today} fixedCategory="borrowers"
          title={t('borrowerCalendar')} intro={t('borrowerIntro')} />
      </section>
    </BorrowerHub>
  );
}
