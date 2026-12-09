import { notFound } from 'next/navigation';
import { findNewsCategoryBySlug } from '@/lib/utils/newsCategories';
import NewsListing from '../../NewsListing';
import { getNewsFeed, newsFeedMetadata, newsFeedQuery } from '../../news-feed';

async function getCategory(params) {
  const { categorySlug } = await params;
  const category = findNewsCategoryBySlug(categorySlug);
  if (!category) notFound();
  return category;
}

export async function generateMetadata({ params, searchParams }) {
  const [category, query] = await Promise.all([getCategory(params), searchParams]);
  return newsFeedMetadata(query, category);
}

export default async function NewsCategoryPage({ params, searchParams }) {
  const [category, rawQuery] = await Promise.all([getCategory(params), searchParams]);
  const query = newsFeedQuery(rawQuery, category);
  const { data, locationPath } = await getNewsFeed(query);
  return <NewsListing query={query} categoryLabel={category.label} data={data} locationPath={locationPath} />;
}
