'use client';

import { useState } from 'react';
import Image from 'next/image';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import { articleBannerImage, defaultArticleImage } from '@/lib/utils/articleImage';

export default function ArticleCoverPhoto({ article }) {
  const [loadFailures, setLoadFailures] = useState(() => new Map());
  const fallback = defaultArticleImage(article);
  const cover = article.coverImage;
  const src = [
    cover?.variants?.articleCover?.url,
    articleBannerImage(article),
    cover?.url,
    cover?.variants?.thumbnail?.url,
  ].find(url => url && url !== fallback && loadFailures.get(url) !== 'failed') || fallback;
  const unoptimized = src.startsWith('/uploads/') || src.startsWith('http:') || loadFailures.get(src) === 'retry-direct';

  const handleImageError = () => {
    if (src === fallback) return;
    // Some hosts serve images to browsers but reject the optimizer's request.
    const failure = !unoptimized && src.startsWith('https:') ? 'retry-direct' : 'failed';
    setLoadFailures(current => new Map(current).set(src, failure));
  };

  const image = (
    <Image
      src={src}
      alt={article.bannerImageAltText || article.title}
      width={1600}
      height={900}
      sizes="100vw"
      loading="eager"
      unoptimized={unoptimized}
      className="h-64 w-full object-cover"
      onError={handleImageError}
    />
  );

  if (src === fallback) return image;

  return (
    <ExpandablePhoto src={src} name={article.bannerImageAltText || article.title} caption={article.bannerImageCaption} className="w-full focus-visible:-outline-offset-2">
      {image}
    </ExpandablePhoto>
  );
}
