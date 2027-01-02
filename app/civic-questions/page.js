import { permanentRedirect } from 'next/navigation';
import CivicQuestionsList from '@/components/civicQuestions/CivicQuestionsList';

export default async function CivicQuestionsPage({ searchParams }) {
  const params = await searchParams;
  if (params?.scope === 'parliament') {
    const filters = new URLSearchParams();
    for (const key of ['status', 'sortBy', 'category', 'search', 'decision', 'closingSoon']) {
      if (typeof params[key] === 'string') filters.set(key, params[key]);
    }
    permanentRedirect('/citizens-parliament' + (filters.size ? '?' + filters : ''));
  }
  return <CivicQuestionsList />;
}
