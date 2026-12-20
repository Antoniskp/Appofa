import { publicPageMetadata } from '@/lib/route-metadata';
import BorrowerHub from './BorrowerHub';

export const generateMetadata = publicPageMetadata('borrowerHub.title', 'borrowerHub.intro', '/funds');

export default function FundsPage() {
  return <BorrowerHub />;
}
