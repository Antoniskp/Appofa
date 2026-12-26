'use client';

import { defaultArticleImage, articleBannerImage } from '@/lib/utils/articleImage';
import Image from 'next/image';
import { useState } from 'react';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';

export default function LocationActivityImage({ item }) {
  const [failedSource, setFailedSource] = useState(null);
  const suggestionPhoto = item.photos?.find((photo) => photo?.url);
  const fallback = defaultArticleImage(item);
  const banner = articleBannerImage(item);
  const source = suggestionPhoto?.url || item.coverImage?.variants?.thumbnail?.url
    || (banner !== fallback ? banner : item.sourceMeta?.thumbnailUrl);
  const image = source && source !== failedSource ? source : null;

  const thumbnail = (
    <Image
      src={image || fallback}
      alt={suggestionPhoto?.caption || ''}
      width={640}
      height={320}
      sizes="(max-width: 768px) 100vw, 40vw"
      unoptimized={image?.startsWith('/uploads/')}
      className="h-40 w-full object-cover"
      onError={() => { if (image) setFailedSource(source); }}
    />
  );
  if (!image || image === fallback) return thumbnail;

  return (
    <ExpandablePhoto
      src={item.coverImage?.variants?.articleCover?.url || image}
      name={suggestionPhoto?.caption || item.title}
      className="z-10 w-full focus-visible:-outline-offset-2"
    >
      {thumbnail}
    </ExpandablePhoto>
  );
}
