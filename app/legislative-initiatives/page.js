import { pageMetadata } from '@/lib/seo';
import { sectionMetadata } from '@/lib/route-metadata';
import SuggestionsPage from '../suggestions/page';

export const generateMetadata = sectionMetadata(pageMetadata(
  'Νομοθετικές Πρωτοβουλίες Πολιτών',
  'Διαβάστε και υποστηρίξτε προτάσεις νόμων πολιτών στην Απόφαση.',
  '/legislative-initiatives',
));

export default function LegislativeInitiativesPage() {
  return <SuggestionsPage />;
}
