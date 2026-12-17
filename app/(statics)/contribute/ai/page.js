import { getLocale, getTranslations } from 'next-intl/server';
import { pageMetadata, SITE_URL } from '@/lib/seo';
import Guide from './Guide';

export async function generateMetadata() {
  const t = await getTranslations('static_pages');
  const metadata = pageMetadata(t('ai_title'), t('ai_invite'), '/contribute/ai');
  const image = `${SITE_URL}/images/ai-community.png`;
  metadata.openGraph.images = [{ url: image, width: 1200, height: 630, alt: t('ai_title') }];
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
