import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { CameraIcon, VideoCameraIcon } from '@heroicons/react/24/outline';
import { VideoPreview } from './VideoThumbnailCard';
import EditorialImage from '@/components/EditorialImage';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import { articleBannerImage, defaultArticleImage } from '@/lib/utils/articleImage';
import { editorialPreview } from '@/lib/utils/editorialPreview';
import { getNewsMedia } from '@/lib/utils/articleMedia';
import { editorialPath } from '@/lib/utils/editorialPath';
import { isVideoProvider } from '@/config/videoProviders';

function PriorityBadge({ article }) {
  const t = useTranslations('news');
  if (!article.newsPlacement) return null;
  const color = article.newsPlacement === 'breaking' ? 'bg-red-700 text-white' : 'bg-amber-100 text-amber-950';
  return (
    <span className={`inline-block rounded px-2 py-1 text-xs font-bold ${color}`}>
      {t(article.newsPlacement)}
    </span>
  );
}

function StoryDate({ article, showTime = false }) {
  const format = useFormatter();
  const timestamp = article.newsApprovedAt || article.publishedAt || article.createdAt;
  const date = new Date(timestamp);
  if (!timestamp || !Number.isFinite(date.getTime())) return null;

  return (
    <time dateTime={date.toISOString()}>
      {format.dateTime(date, {
        day: 'numeric',
        month: 'short',
        ...(showTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
        timeZone: 'Europe/Athens',
      })}
    </time>
  );
}

function StoryCover({ article, ...props }) {
  if (article.type === 'video') {
    return (
      <Link href={editorialPath(article)} aria-label={article.title} className={`group relative block ${props.className}`}>
        <VideoPreview article={article} videoTitle={article.title} embedded sizes={props.sizes} loading={props.loading} />
      </Link>
    );
  }
  return <PhotoCover article={article} {...props} />;
}

function PhotoCover({ article, className, sizes, loading }) {
  const [failedSources, setFailedSources] = useState([]);
  const fallback = defaultArticleImage(article);
  const banner = articleBannerImage(article);
  const variants = article.coverImage?.variants;
  const cover = variants?.articleCover?.url || article.coverImage?.url ||
    (banner !== fallback ? banner : article.sourceMeta?.thumbnailUrl);
  const src = [cover, variants?.thumbnail?.url, fallback]
    .find(url => url && !failedSources.includes(url));
  const alt = article.bannerImageAltText || article.coverImage?.altText || '';
  const photo = src && <Image
    src={src}
    alt={src === fallback ? '' : alt}
    fill
    loading={loading}
    sizes={sizes}
    unoptimized={src.startsWith('/uploads/') || src.startsWith('http:')}
    className="object-cover"
    onError={() => setFailedSources(current => [...current, src])}
  />;

  return (
    <div className={`relative bg-blue-100 ${className}`}>
      {src && src !== fallback ? (
        <ExpandablePhoto
          src={cover && !failedSources.includes(cover) ? cover : src}
          name={alt || article.title}
          caption={article.bannerImageCaption || article.coverImage?.caption}
          className="h-full w-full align-top focus-visible:-outline-offset-2"
        >
          {photo}
        </ExpandablePhoto>
      ) : photo}
    </div>
  );
}

export function EditorialLead({ article, heading: Heading = 'h2', zoomCover = false, showMedia = false, fillColumn = false }) {
  const t = useTranslations('home');
  const tArticles = useTranslations('articles');
  const summary = editorialPreview(article, 220);
  const cover = article.coverImage?.variants?.articleCover?.url || articleBannerImage(article);
  const label = article.type === 'video' ? article.category || tArticles('video')
    : article.type === 'news'
    ? article.category || t('content_badge_news')
    : article.type === 'analysis' ? t('content_badge_analysis') : t('content_badge_article');

  return (
    <article className={fillColumn ? 'min-w-0 md:flex md:flex-col md:self-stretch' : 'min-w-0'}>
      <Link href={editorialPath(article)} className="group block">
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge article={article} />
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">{label}</p>
        </div>
        <Heading className="mt-2 break-words text-left font-serif text-[clamp(1.875rem,4.1vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-charcoal group-hover:text-blue-700">
          {article.title}
        </Heading>
        {summary && <p className="mt-3 line-clamp-3 max-w-prose text-base leading-relaxed text-gray-700">{summary}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          <StoryDate article={article} showTime={article.type === 'news'} />
          {showMedia && <NewsMediaIcons article={article} />}
        </div>
        {!zoomCover && <EditorialImage src={cover} alt={article.bannerImageAltText || ''} className="mt-4 aspect-video w-full rounded-sm object-cover sm:aspect-[2/1]" />}
      </Link>
      {zoomCover && <StoryCover article={article} loading="eager" className={`mt-4 aspect-video overflow-hidden rounded-sm sm:aspect-[2/1] ${fillColumn ? 'md:w-full md:grow' : ''}`}
        sizes="(max-width: 767px) calc(100vw - 2rem), (max-width: 1279px) 60vw, 752px" />}
    </article>
  );
}

function NewsMediaIcons({ article }) {
  const t = useTranslations('news');
  const { video, scenePhotos } = getNewsMedia(article);
  const badgeClassName = 'inline-flex items-center rounded bg-blue-50 p-1 text-blue-800';

  return (
    <>
      {video && <span className={badgeClassName} title={t('contains_video')}>
        <VideoCameraIcon className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{t('contains_video')}</span>
      </span>}
      {scenePhotos && <span className={badgeClassName} title={t('contains_scene_photos')}>
        <CameraIcon className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{t('contains_scene_photos')}</span>
      </span>}
    </>
  );
}

function StoryMeta({ article, showCategory = true, showMedia = false }) {
  const t = useTranslations('articles');
  const video = isVideoProvider(article.sourceProvider) &&
    (article.embedUrl || article.embedHtml || article.sourceUrl);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
      <PriorityBadge article={article} />
      <span className="font-semibold tabular-nums text-blue-700"><StoryDate article={article} showTime={article.type === 'news'} /></span>
      {showCategory && article.category && <span>{article.category}</span>}
      {showMedia ? <NewsMediaIcons article={article} /> : video && <span>{t('video')}</span>}
    </div>
  );
}

export function EditorialHeadline({ article, heading: Heading = 'h3', showCategory = true }) {
  return (
    <div className="flex items-start gap-3">
      <Link href={editorialPath(article)} className="group block min-h-11 min-w-0 flex-1 py-3.5">
        <StoryMeta article={article} showCategory={showCategory} />
        <Heading className="mt-1 break-words text-left font-serif text-lg font-bold leading-snug text-charcoal group-hover:text-blue-700 sm:text-xl">
          {article.title}
        </Heading>
      </Link>
    </div>
  );
}

export function EditorialStoryCard({ article, heading: Heading = 'h3' }) {
  const t = useTranslations('common');
  const summary = editorialPreview(article, 160);
  const isNews = article.type === 'news';
  const author = isNews ? null : article.hideAuthor ? t('anonymous') : (article.type === 'video' && article.sourceMeta?.authorName) || article.author?.username;

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-brand-border bg-white">
      <StoryCover article={article} className="aspect-video" sizes="(max-width: 639px) calc(100vw - 2rem), (max-width: 1023px) 50vw, (max-width: 1279px) 33vw, 390px" />
      <Link href={editorialPath(article)} className="group block flex-1 p-4 focus-visible:-outline-offset-2 sm:p-5">
        <StoryMeta article={article} showMedia={isNews} />
        <Heading className="mt-2 break-words text-left font-serif text-xl font-bold leading-tight text-charcoal group-hover:text-blue-700 sm:text-2xl">
          {article.title}
        </Heading>
        {summary && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-gray-700">{summary}</p>}
        {author && <p className="mt-2 text-xs text-gray-600">{author}</p>}
      </Link>
    </article>
  );
}
