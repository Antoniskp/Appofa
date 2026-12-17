import { metaDescription } from '@/lib/utils/editorialPreview';
import { articleBannerImage } from '@/lib/utils/articleImage';
import { SITE_URL, DEFAULT_OG_IMAGE, serializeJsonLd } from '@/lib/seo';
import ArticleDetailClient from './ArticleDetailClient';
import { editorialPath } from '@/lib/utils/editorialPath';
import { getTranslations } from 'next-intl/server';
import { editorialFallbackMetadata, getCanonicalEditorialArticle, getEditorialArticle } from '@/lib/api/editorial-server';

function absoluteImageUrl(url) {
  if (!url) return DEFAULT_OG_IMAGE;
  try {
    return new URL(url, SITE_URL).toString();
  } catch {
    return DEFAULT_OG_IMAGE;
  }
}

export async function generateMetadata({ params }) {
  const { id, article, restricted } = await getEditorialArticle(params);
  if (!article) {
    const t = await getTranslations('articles');
    return editorialFallbackMetadata('articles', id, restricted, t('single_title'));
  }

  const canonicalUrl = SITE_URL + editorialPath(article);
  const image = absoluteImageUrl(article.coverImage?.variants?.articleCover?.url || articleBannerImage(article));
  const description = metaDescription(article);

  return {
    title: article.title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'article',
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

export default async function ArticleDetailPage({ params, searchParams }) {
  const article = await getCanonicalEditorialArticle('articles', params, searchParams);
  const canonicalUrl = article && SITE_URL + editorialPath(article);

  const jsonLd = article
    ? {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: article.title,
        description: metaDescription(article),
        image: absoluteImageUrl(article.coverImage?.variants?.articleCover?.url || articleBannerImage(article)),
        datePublished: article.publishedAt || article.createdAt,
        dateModified: article.updatedAt || article.createdAt,
        author: !article.hideAuthor && article.author?.username
          ? { '@type': 'Person', name: article.author.username }
          : undefined,
        url: canonicalUrl,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl,
        },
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
