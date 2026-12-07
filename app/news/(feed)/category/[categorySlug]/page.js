import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { pageMetadata } from '@/lib/seo';
import { findNewsCategoryBySlug, getNewsCategoryHref } from '@/lib/utils/newsCategories';
import { NewsHeading } from '../../NewsListing';

async function getCategory(params) {
  const { categorySlug } = await params;
  const category = findNewsCategoryBySlug(categorySlug);
  if (!category) notFound();
  return category;
}

export async function generateMetadata({ params }) {
  const [{ value, label }, t] = await Promise.all([getCategory(params), getTranslations()]);
  const title = `${label} | ${t('news.title')}`;
  return pageMetadata(title, t('news.category_description', { category: label }), getNewsCategoryHref(value));
}

export default async function NewsCategoryPage({ params }) {
  const { label } = await getCategory(params);
  return <NewsHeading category={label} />;
}
