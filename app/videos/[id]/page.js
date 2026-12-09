import { metaDescription } from '@/lib/utils/editorialPreview';
import ArticleDetailClient from '@/app/articles/[id]/ArticleDetailClient';
import { getTranslations } from 'next-intl/server';
import { SITE_URL, DEFAULT_OG_IMAGE, serializeJsonLd } from '@/lib/seo';
import { editorialPath } from '@/lib/utils/editorialPath';
import { getCanonicalEditorialArticle, getEditorialArticle } from '@/lib/api/editorial-server';

function absoluteImageUrl(url) {
  if (!url) return DEFAULT_OG_IMAGE;
  try {
    return new URL(url, SITE_URL).toString();
  } catch {
    return DEFAULT_OG_IMAGE;
  }
}

export async function generateMetadata({ params }) {
  const { article, restricted } = await getEditorialArticle(params);
  if (!article) {
    const t = await getTranslations('videos');
    return {
      title: t('title'), alternates: null, openGraph: null, twitter: null,
      ...(restricted && { robots: { index: false, follow: true } }),
    };
  }

  const canonicalUrl = SITE_URL + editorialPath(article);
  const image = absoluteImageUrl(article.sourceMeta?.thumbnailUrl || article.bannerImageUrl);
  const description = metaDescription(article);

  return {
    title: article.title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'video.other',
      title: article.title,
      description,
      url: canonicalUrl,
      images: [{ url: image, width: 1200, height: 630, alt: article.title }],
      publishedTime: article.publishedAt || article.createdAt,
      modifiedTime: article.updatedAt,
    },
    twitter: {
      card: 'summary_large_image',
      title: article.title,
      description,
      images: [image],
    },
  };
}

export default async function VideoDetailPage({ params, searchParams }) {
  const article = await getCanonicalEditorialArticle('videos', params, searchParams);

  const jsonLd = article
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: article.title,
        description: metaDescription(article),
        thumbnailUrl: absoluteImageUrl(article.sourceMeta?.thumbnailUrl || article.bannerImageUrl),
        uploadDate: article.publishedAt || article.createdAt,
        url: SITE_URL + editorialPath(article),
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      )}
      <ArticleDetailClient initialArticle={article} />
    </>
  );
}
