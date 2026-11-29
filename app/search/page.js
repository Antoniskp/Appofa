import { privatePageMetadata } from '@/lib/route-metadata';
import SearchPageClient from './SearchPageClient';

export const generateMetadata = privatePageMetadata('siteSearch.title');

export default async function SearchPage({ searchParams }) {
  return <SearchPageClient params={await searchParams} />;
}
