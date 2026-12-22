import { getLocale } from 'next-intl/server';
import {
  AcademicCapIcon, BeakerIcon, BookOpenIcon, BuildingLibraryIcon, BuildingOffice2Icon,
  ChartBarIcon, ClipboardDocumentListIcon, CodeBracketIcon, GlobeEuropeAfricaIcon,
  HeartIcon, NewspaperIcon, PresentationChartLineIcon, ScaleIcon, UserGroupIcon,
  VideoCameraIcon, WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { pageMetadata } from '@/lib/seo';
import { invitationPath } from '@/lib/invitationRoutes';

export const invitations = {
  citizens: { Icon: UserGroupIcon, color: 'bg-[#163f40]', links: ['/locations', '/polls', '/progress', '/dream-team/gr'], destination: '/suggestions/new' },
  students: { Icon: AcademicCapIcon, color: 'bg-[#163f40]', links: ['/topics', '/contribute'], destination: '/suggestions/new' },
  'greeks-abroad': { Icon: GlobeEuropeAfricaIcon, color: 'bg-[#163f40]', links: ['/locations', '/suggestions'], destination: '/suggestions/new' },
  healthcare: { Icon: HeartIcon, color: 'bg-[#67394a]', links: ['/health-insurance', '/suggestions'], destination: '/suggestions/new' },
  researchers: { Icon: BeakerIcon, color: 'bg-[#67394a]', links: ['/analyses', '/suggestions'], destination: '/articles/new?type=analysis' },
  'public-servants': { Icon: ClipboardDocumentListIcon, color: 'bg-[#514161]', links: ['/citizen-help', '/digital-services'], destination: '/suggestions/new' },
  'local-government': { Icon: BuildingOffice2Icon, color: 'bg-[#514161]', links: ['/locations', '/civic-questions', '/progress'], destination: '/polls/create' },
  statisticians: { Icon: PresentationChartLineIcon, color: 'bg-[#674233]', links: ['/polls', '/economy'], destination: '/polls/create' },
  educators: { Icon: BookOpenIcon, color: 'bg-[#273b34]', links: ['/education', '/polls'], destination: '/polls/create' },
  engineers: { Icon: WrenchScrewdriverIcon, color: 'bg-[#304868]', links: ['/map', '/progress'], destination: '/suggestions/new' },
  reporters: { Icon: NewspaperIcon, color: 'bg-[#163f40]', links: ['/news', '/rules'], destination: '/my-news?create=1' },
  technologists: { Icon: CodeBracketIcon, color: 'bg-[#304868]', links: ['/contribute', '/platform/technology', '/github-files'], destination: '/feedback' },
  economists: { Icon: ChartBarIcon, color: 'bg-[#674233]', links: ['/economy', '/analyses'], destination: '/articles/new?type=analysis' },
  'legal-professionals': { Icon: ScaleIcon, color: 'bg-[#514161]', links: ['/parliamentary-consultations', '#legal-library'], destination: '/articles/new?type=analysis' },
  creators: { Icon: VideoCameraIcon, color: 'bg-[#273b34]' },
  'political-leaders': { Icon: BuildingLibraryIcon, color: 'bg-[#163f40]' },
};

export async function invitationCopy() {
  const locale = await getLocale();
  return (await import(`./${locale}.json`)).default;
}

export function invitationMetadata(role) {
  return async () => {
    const copy = await invitationCopy();
    const { title, intro } = copy[role];
    return pageMetadata(`${copy.invitation} · ${title}`, intro, invitationPath(role));
  };
}
