import FeedbackPageClient from './FeedbackPageClient';
import { publicPageMetadata } from '@/lib/route-metadata';
import { limits } from '@/config/platformFeedback.json';

export const generateMetadata = publicPageMetadata('feedback.title', 'feedback.description', '/feedback');

export default async function FeedbackPage({ searchParams }) {
  const { from } = await searchParams;
  const sourcePath = typeof from === 'string' && from.length <= limits.sourcePath &&
    /^\/(?!\/)[^?#\\\s\p{Cc}]*$/u.test(from) ? from : null;
  return <FeedbackPageClient sourcePath={sourcePath} />;
}
