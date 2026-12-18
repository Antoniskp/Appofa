import { getLocale, getTranslations } from 'next-intl/server';
import { pageMetadata, SITE_URL } from '@/lib/seo';
import Guide from './Guide';
import communityImage from '@/public/images/ai-community.png';

export async function generateMetadata() {
  const t = await getTranslations('static_pages');
  const metadata = pageMetadata(t('ai_title'), t('ai_invite'), '/contribute/ai');
  const image = new URL(communityImage.src, SITE_URL).href;
  metadata.openGraph.images = [{ url: image, width: communityImage.width, height: communityImage.height, alt: t('ai_title') }];
  metadata.twitter.images = [image];
  return metadata;
}

export default async function AiContributionPage({ searchParams }) {
  const locale = await getLocale();
  const t = await getTranslations('static_pages');
  const { place } = await searchParams;
  const initialPlace = typeof place === 'string' && /^[\p{L}\p{M}\d .,'’()-]{1,80}$/u.test(place) ? place : '';
  const content = (await import(`./${locale}.json`)).default;
  return <Guide key={initialPlace} initialPlace={initialPlace} text={content} title={t('ai_title')}
    back={t('contribute_title')} url="https://appofasi.gr/contribute/ai" />;
}
