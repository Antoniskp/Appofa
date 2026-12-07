import { topicHref } from './topics';
import { getNewsCategoryHref } from './newsCategories';

export function buildTaxonomyHref(basePath, key, value) {
  if (key === 'tag') return topicHref(value);
  if (!basePath || !key || !value) return basePath;
  if (basePath === '/news' && key === 'category') return getNewsCategoryHref(value);
  const params = new URLSearchParams({ [key]: String(value) });
  return `${basePath}?${params.toString()}`;
}

export function getArticleListPath(type) {
  const normalized = String(type || '').toLowerCase();
  if (normalized === 'news') return '/news';
  if (normalized === 'video') return '/videos';
  if (normalized === 'analysis') return '/analyses';
  return '/articles';
}

export function getArticleTypeHref(type) {
  const normalized = String(type || '').toLowerCase();
  if (normalized === 'personal') {
    return buildTaxonomyHref('/articles', 'type', 'personal');
  }
  return getArticleListPath(normalized);
}
