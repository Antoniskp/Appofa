import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { articleBannerImage, defaultArticleImage } from './articleImage';
import { isVideoProvider } from '@/config/videoProviders';

const markdown = unified().use(remarkParse).use(remarkGfm).use(remarkRehype);

export function isArticleMediaUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;

  try {
    return ['http:', 'https:'].includes(new URL(trimmed).protocol);
  } catch {
    return false;
  }
}

export function isVideoLabel(text) {
  return /^video$/i.test(text);
}

function containsElement(node, matches) {
  return matches(node) || Boolean(node.children?.some(child => containsElement(child, matches)));
}

export function getNewsMedia(article) {
  const embeddedVideo = isVideoProvider(article.sourceProvider) && Boolean(article.sourceUrl);
  const scenePhotosMarked = article.hasScenePhotos === true;
  const banner = articleBannerImage(article);
  const hasCover = Boolean(article.coverImage?.url || (
    banner !== defaultArticleImage(article) && banner !== article.sourceMeta?.thumbnailUrl && isArticleMediaUrl(banner)
  ));
  const checkImages = scenePhotosMarked && !hasCover;
  const checkVideo = !embeddedVideo && article.content?.includes('[');
  const body = article.content && (checkImages || checkVideo) && markdown.runSync(markdown.parse(article.content));

  const video = embeddedVideo || Boolean(body && checkVideo && containsElement(body, node =>
    node.tagName === 'a' && isArticleMediaUrl(node.properties.href) &&
    isVideoLabel(node.children.filter(child => child.type === 'text').map(child => child.value).join(''))
  ));
  const scenePhotos = scenePhotosMarked && (hasCover || Boolean(body && containsElement(body, node =>
    node.tagName === 'img' && isArticleMediaUrl(node.properties.src)
  )));

  return { video, scenePhotos };
}
