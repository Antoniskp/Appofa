import FeedbackReview from './FeedbackReview';
import { privatePageMetadata } from '@/lib/route-metadata';

export const generateMetadata = privatePageMetadata('feedback.reviewTitle');

export default function AdminFeedbackPage() {
  return <FeedbackReview />;
}
