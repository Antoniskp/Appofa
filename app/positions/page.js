import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { StandalonePositionsPanel } from '@/components/positions/PositionsPanel';
import { fetchPublicMetadata } from '@/lib/route-metadata';
import { pageMetadata } from '@/lib/seo';
import { buildQueryEndpoint } from '@/lib/utils/queryString';
import { positionPageHref, PUBLIC_POSITION_SEED, publicPositionDefaults, readPositionQuery } from '@/lib/utils/positionFilters';

export async function generateMetadata({ searchParams }) {
  const [query, t] = await Promise.all([searchParams, getTranslations('positions')]);
  const { page, categoryId, organization, search, sort, seed, voteView } = readPositionQuery(query);
  const filtered = categoryId || organization || search.trim() ||
    sort !== publicPositionDefaults.sort || seed !== PUBLIC_POSITION_SEED || voteView !== publicPositionDefaults.voteView;
  const metadata = pageMetadata(t('public_heading'), t('description'), positionPageHref(filtered ? 1 : page));
  return filtered ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

export default async function PositionsPage({ searchParams }) {
  const { page, categoryId, organization, sort, seed, search } = readPositionQuery(await searchParams);
  const filters = { categoryId, organization, sort, seed, search: search.trim() };
  const endpoint = buildQueryEndpoint('/api/positions', { ...filters, page });
  const result = (await fetchPublicMetadata(endpoint, { cache: 'no-store' }))?.data;
  if (result && page > Math.max(1, result.pagination.pages)) notFound();

  return <div className="min-h-screen bg-gray-50 py-8">
    <div className="app-container">
      <StandalonePositionsPanel initialResult={result} initialFilters={filters} initialPage={page} />
    </div>
  </div>;
}
