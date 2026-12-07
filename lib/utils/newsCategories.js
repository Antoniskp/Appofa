import articleCategories from '@/config/articleCategories.json';
import { slugify } from './slugify';

export const newsCategories = articleCategories.articleTypes.news.categories.map(category => {
  const { value, label } = typeof category === 'string' ? { value: category, label: category } : category;
  return { value, label, slug: slugify(value) };
});

export function findNewsCategoryBySlug(segment) {
  if (!segment) return undefined;
  try {
    const slug = decodeURIComponent(segment);
    return newsCategories.find(category => category.slug === slug);
  } catch {
    return undefined;
  }
}

export function getNewsCategoryHref(category, searchParams) {
  const section = newsCategories.find(({ value }) => value === category);
  const params = new URLSearchParams(searchParams);
  params.delete('category');
  if (category && !section) params.set('category', category);

  const query = params.toString();
  const path = section ? `/news/category/${encodeURIComponent(section.slug)}` : '/news';
  return query ? `${path}?${query}` : path;
}
