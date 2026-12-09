import { idSlug } from './slugify';

export function editorialPath({ id, title, type }) {
  const section = type === 'news' ? 'news' : type === 'video' ? 'videos' : 'articles';
  return `/${section}/${encodeURIComponent(idSlug(id, title))}`;
}

export function matchesEditorialPath(path, canonical) {
  return path === canonical || path === decodeURIComponent(canonical);
}
