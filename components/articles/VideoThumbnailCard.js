'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { formatDistanceToNow } from 'date-fns';
import { editorialPath } from '@/lib/utils/editorialPath';
import { isExpiredTikTokCover } from '@/lib/utils/tiktokEmbed';
import { articleBannerImage, defaultArticleImage } from '@/lib/utils/articleImage';
import { useFormatter, useTranslations } from 'next-intl';

function ProviderBadge({ provider }) {
  if (provider === 'youtube') {
    return (
      <span className="inline-flex items-center gap-1 bg-red-600 text-white text-xs font-bold px-1.5 py-0.5 rounded shadow">
        <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current" aria-hidden="true">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
        YT
      </span>
    );
  }
  if (provider === 'tiktok') {
    return (
      <span className="inline-flex items-center gap-1 bg-gray-900 text-white text-xs font-bold px-1.5 py-0.5 rounded shadow">
        <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z" />
        </svg>
        TikTok
      </span>
    );
  }
  if (provider === 'facebook') {
    return <span className="inline-flex bg-blue-700 text-white text-xs font-bold px-1.5 py-0.5 rounded shadow">Facebook</span>;
  }
  return null;
}

export function VideoPreview({ article, videoTitle, isHomepage = false, embedded = false, sizes, loading = 'lazy' }) {
  const { sourceProvider, sourceMeta, category } = article;
  const [failedThumbnails, setFailedThumbnails] = useState([]);
  const [loadedThumbnail, setLoadedThumbnail] = useState(null);
  const banner = articleBannerImage(article);
  const cover = article.coverImage?.variants?.thumbnail?.url || (banner !== defaultArticleImage(article) && banner);
  const isTikTok = sourceProvider === 'tiktok';
  const useCoverFallback = embedded || isHomepage || sourceProvider === 'facebook' || isTikTok;
  const thumbnail = useCoverFallback
    ? [sourceMeta?.thumbnailUrl, cover].find(src =>
      src && !failedThumbnails.includes(src) && !(isTikTok && isExpiredTikTokCover(src)))
    : sourceMeta?.thumbnailUrl;

  return (
    <div className={`overflow-hidden bg-gray-900 ${embedded ? 'absolute inset-0' : isHomepage ? 'relative aspect-[16/10]' : 'relative aspect-video'}`}>
      {thumbnail ? (
        <Image
          src={thumbnail}
          alt={isHomepage ? '' : videoTitle}
          fill
          sizes={sizes || "(max-width: 768px) 100vw, 33vw"}
          className={isHomepage ? `object-contain ${loadedThumbnail === thumbnail ? '' : 'opacity-0'}` : 'object-cover'}
          loading={loading}
          onLoad={isHomepage ? () => setLoadedThumbnail(thumbnail) : undefined}
          onError={useCoverFallback ? () => setFailedThumbnails(urls => [...urls, thumbnail]) : undefined}
        />
      ) : isTikTok ? (
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-teal-800 via-slate-900 to-rose-800" />
      ) : (
        !isHomepage && <div className="w-full h-full flex items-center justify-center bg-gray-900">
          <span className="text-white text-3xl">▶</span>
        </div>
      )}

      {/* Dark overlay on hover */}
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-200" />

      {/* Play button overlay */}
      <div aria-hidden="true" className={`absolute flex items-center justify-center pointer-events-none ${isHomepage && thumbnail ? 'bottom-2 right-2' : 'inset-0'}`}>
        <div className="w-10 h-10 rounded-full bg-black/50 flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity duration-200">
          <span className="text-white text-base ml-0.5">▶</span>
        </div>
      </div>

      {/* Provider badge — bottom-left */}
      <div className="absolute bottom-2 left-2">
        <ProviderBadge provider={sourceProvider} />
      </div>

      {/* Category badge — top-right */}
      {!embedded && !isHomepage && category && (
        <div className="absolute top-2 right-2">
          <span className="text-xs font-medium text-blue-700 bg-white/90 border border-blue-100 px-1.5 py-0.5 rounded-full shadow-sm">
            {category}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * VideoThumbnailCard
 *
 * Compact video card for the archive and homepage.
 * Clicking navigates to the article detail page.
 *
 * Props:
 *   article  {object}  video article object from the API
 *   variant  {string}  'homepage' for a full-frame preview and localized date
 */
export default function VideoThumbnailCard({ article, variant }) {
  const tArticles = useTranslations('articles');
  const format = useFormatter();
  if (!article) return null;

  const {
    id,
    title,
    category,
    sourceMeta,
    author,
    createdAt,
  } = article;

  const isHomepage = variant === 'homepage';
  const videoTitle = title || sourceMeta?.title || tArticles('video');
  const authorName = sourceMeta?.authorName || author?.username || null;
  const articleHref = editorialPath({ id, title, type: 'video' });
  const date = new Date(createdAt);
  const hasDate = createdAt && Number.isFinite(date.getTime());

  return (
    <Link
      href={articleHref}
      className="rounded-xl overflow-hidden bg-white shadow-sm border border-gray-100 transition-all duration-200 hover:shadow-md hover:scale-[1.02] flex flex-col group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      aria-label={videoTitle}
    >
      <VideoPreview article={article} videoTitle={videoTitle} isHomepage={isHomepage} />

      {/* Metadata below thumbnail */}
      {isHomepage ? (
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-3 break-words font-semibold leading-snug text-charcoal group-hover:text-copper">{videoTitle}</h3>
          {authorName && <p className="truncate text-sm text-gray-700">{authorName}</p>}
          {(category || hasDate) && <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-gray-600">
            {category && <span className="font-semibold text-copper">{category}</span>}
            {hasDate && <time dateTime={date.toISOString()}>{format.dateTime(date, { dateStyle: 'medium', timeZone: 'Europe/Athens' })}</time>}
          </p>}
        </div>
      ) : (
        <div className="p-2.5 flex flex-col gap-0.5 flex-1">
          <p className="text-sm font-semibold text-gray-900 line-clamp-2 leading-snug group-hover:text-blue-700 transition-colors">{videoTitle}</p>
          {authorName && <p className="text-xs text-gray-500 truncate">{authorName.startsWith('@') ? authorName : `@${authorName}`}</p>}
          {hasDate && <p className="text-xs text-gray-400">{formatDistanceToNow(date, { addSuffix: true })}</p>}
        </div>
      )}
    </Link>
  );
}
