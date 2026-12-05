/**
 * Utility functions for article type display
 */

// Article type constants
export const ARTICLE_TYPES = ['personal', 'articles', 'news', 'video', 'analysis'];

export function getArticleCreatedMessageKey(article) {
  if (article.status === 'published') return 'article_published';
  if (article.type === 'news' && !article.newsApprovedAt) return 'submitted_for_review';
  if (article.status === 'draft') return 'saved_as_draft';
  return 'created_successfully';
}

/**
 * Get the display label for an article type
 * @param {string} type - Article type (personal, articles, news, video)
 * @returns {string} Display label in Greek
 */
export function getArticleTypeLabel(type) {
  switch (type) {
    case 'analysis':
      return 'Ανάλυση';
    case 'personal':
      return 'Προσωπικό';
    case 'articles':
      return 'Άρθρα';
    case 'news':
      return 'Νέα';
    case 'video':
      return 'Βίντεο';
    default:
      return type;
  }
}

/**
 * Get the CSS classes for an article type badge
 * @param {string} type - Article type (personal, articles, news, video)
 * @returns {string} CSS classes for the badge
 */
export function getArticleTypeClasses(type) {
  switch (type) {
    case 'analysis':
      return 'bg-cyan-100 text-cyan-800';
    case 'personal':
      return 'bg-gray-100 text-gray-800';
    case 'articles':
      return 'bg-purple-100 text-purple-800';
    case 'news':
      return 'bg-green-100 text-green-800';
    case 'video':
      return 'bg-red-100 text-red-800';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

/**
 * Render an article type badge
 * @param {string} type - Article type
 * @param {string} size - Badge size ('sm', 'md', 'lg')
 * @returns {object} Badge properties
 */
export function getArticleTypeBadge(type, size = 'sm') {
  const sizeClasses = {
    sm: 'text-xs px-2 py-1',
    md: 'text-sm px-3 py-1',
    lg: 'text-base px-4 py-2'
  };
  
  return {
    label: getArticleTypeLabel(type),
    className: `inline-block rounded ${getArticleTypeClasses(type)} ${sizeClasses[size]}`
  };
}

/**
 * Check if an article type requires a category
 * @param {string} type - Article type
 * @param {object} categoriesConfig - Article categories configuration object
 * @returns {boolean} True if category is required
 */
export function isCategoryRequired(type, categoriesConfig) {
  const typeConfig = categoriesConfig?.articleTypes?.[type];
  if (!typeConfig) return false;
  if ('categoryRequired' in typeConfig) return typeConfig.categoryRequired;
  return typeConfig.categories?.length > 0;
}

