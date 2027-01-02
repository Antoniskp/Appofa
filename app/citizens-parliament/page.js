import CivicQuestionsList from '@/components/civicQuestions/CivicQuestionsList';
import { publicPageMetadata } from '@/lib/route-metadata';

export const generateMetadata = publicPageMetadata('citizensParliament.title', 'citizensParliament.intro', '/citizens-parliament');

export default function CitizensParliamentPage() {
  return <CivicQuestionsList citizensParliament />;
}
