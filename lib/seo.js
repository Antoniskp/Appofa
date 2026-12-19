export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || 'https://appofasi.gr').replace(/\/+$/, '');
export const DEFAULT_OG_IMAGE = `${SITE_URL}/images/branding/news default.png`;

export function pageMetadata(title, description, path) {
  const url = `${SITE_URL}${path}`;
  const isHome = path === '/';
  const image = isHome
    ? { url: `${SITE_URL}/images/branding/appofa-app-icon.png`, width: 1024, height: 1024, alt: 'Appofasi' }
    : { url: DEFAULT_OG_IMAGE, alt: 'Απόφαση' };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website', siteName: 'Απόφαση', title, description, url,
      images: [image],
    },
    twitter: { card: isHome ? 'summary' : 'summary_large_image', title, description, images: [image.url] },
  };
}

export function serializeJsonLd(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
