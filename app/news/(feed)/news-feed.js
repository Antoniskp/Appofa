import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { fetchPublicMetadata } from '@/lib/route-metadata';
import { pageMetadata } from '@/lib/seo';
import { getNewsCategoryHref, newsCategories } from '@/lib/utils/newsCategories';
import { buildQueryEndpoint } from '@/lib/utils/queryString';

export function newsFeedQuery(query, section) {
  const first = (value) => Array.isArray(value) ? value[0] : value;
  const rawPage = first(query.page);
  const rawLocation = first(query.locationId);
  const page = /^\d+$/.test(rawPage) && Number(rawPage) <= 100000 ? Number(rawPage) || 1 : 1;
  const locationId = /^[1-9]\d*$/.test(rawLocation) && Number(rawLocation) <= 2147483647 ? Number(rawLocation) : undefined;
  const category = section?.value || first(query.category) || '';
  const tag = first(query.tag)?.trim() || '';
  const search = first(query.search)?.trim() || '';
  return { category, tag, search, locationId, page };
}

export async function newsFeedMetadata(query, section) {
  const t = await getTranslations('news');
  const { category, tag, search, locationId, page } = newsFeedQuery(query, section);
  const knownCategory = newsCategories.find(({ value }) => value === category);
  const filtered = Boolean(search || tag || locationId || (category && !knownCategory));
  const title = knownCategory ? `${knownCategory.label} | ${t('title')}` : t('seo_title');
  const description = knownCategory ? t('category_description', { category: knownCategory.label }) : t('seo_description');
  const params = !filtered && page > 1 ? { page } : undefined;
  const metadata = pageMetadata(title, description, getNewsCategoryHref(knownCategory?.value, params));
  return filtered ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

export async function getNewsFeed({ category, search, tag, locationId, page }) {
  const path = buildQueryEndpoint('/api/articles', {
    page,
    limit: 12,
    status: 'published',
    type: 'news',
    orderBy: 'newsApprovedAt',
    order: 'desc',
    category: category || undefined,
    search: search || undefined,
    tag: tag || undefined,
    locationId,
  });
  const options = search || tag || locationId ? { cache: 'no-store' } : { next: { revalidate: 60 } };
  const [response, locationResponse, countsResponse] = await Promise.all([
    fetchPublicMetadata(path, options),
    locationId && fetchPublicMetadata(`/api/locations/${locationId}`),
    fetchPublicMetadata('/api/articles/category-counts?type=news&status=published', { next: { revalidate: 60 } }),
  ]);
  const data = response?.data ?? null;
  if (data && page > Math.max(1, data.pagination.totalPages)) notFound();

  const locationPath = [];
  for (let location = locationResponse?.location; location; location = location.parent) {
    locationPath.unshift({ id: location.id, name: location.name });
  }
  return { data, locationPath, categoryCounts: countsResponse?.data?.counts };
}
