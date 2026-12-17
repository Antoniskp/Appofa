import { SITE_URL, DEFAULT_OG_IMAGE, serializeJsonLd } from '@/lib/seo';
import { cache } from 'react';
import { fetchPublicMetadata } from '@/lib/route-metadata';
import SuggestionDetailClient from './SuggestionDetailClient';

const fetchSuggestion = cache(async (id) => {
  const numericId = parseInt(id, 10);
  if (!numericId) return null;
  const result = await fetchPublicMetadata(`/api/suggestions/${numericId}`, { next: { revalidate: 60 } });
  return result?.data || null;
});

export async function generateMetadata({ params }) {
  const { id } = await params;
  const suggestion = await fetchSuggestion(id);
  if (!suggestion) {
    return {
      title: 'Πρόταση',
      alternates: { canonical: `${SITE_URL}/suggestions/${id}` },
    };
  }

  const canonicalUrl = `${SITE_URL}/suggestions/${suggestion.id}`;
  const description = suggestion.body || `Δείτε την πρόταση "${suggestion.title}" στην Απόφαση.`;

  return {
    title: suggestion.title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'article',
      title: suggestion.title,
      description,
      url: canonicalUrl,
      images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: suggestion.title }],
      publishedTime: suggestion.createdAt,
      modifiedTime: suggestion.updatedAt,
    },
    twitter: {
      card: 'summary_large_image',
      title: suggestion.title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export default async function SuggestionDetailPage({ params }) {
  const { id } = await params;
  const suggestion = await fetchSuggestion(id);
  const canonicalUrl = suggestion ? `${SITE_URL}/suggestions/${suggestion.id}` : null;

  const jsonLd = suggestion
    ? {
        '@context': 'https://schema.org',
        '@type': 'CreativeWork',
        name: suggestion.title,
        description: suggestion.body || '',
        image: DEFAULT_OG_IMAGE,
        dateCreated: suggestion.createdAt,
        dateModified: suggestion.updatedAt || suggestion.createdAt,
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
      <SuggestionDetailClient key={id} initialSuggestion={suggestion} />
    </>
  );
}
