import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import EditorialImage from '@/components/EditorialImage';
import HomepageSection from '@/components/HomepageSection';
import { ImageTopCard } from '@/components/ui/Card';
import { articleBannerImage, defaultArticleImage } from '@/lib/utils/articleImage';
import { editorialPreview } from '@/lib/utils/editorialPreview';
import { idSlug } from '@/lib/utils/slugify';

function articleHref(article) {
  const prefix = article.type === 'news' ? '/news' : '/articles';
  return `${prefix}/${idSlug(article.id, article.title)}`;
}

function EditorialMeta({ article, showType = true }) {
  const t = useTranslations('home');
  const format = useFormatter();
  const date = new Date(article.newsApprovedAt || article.publishedAt || article.createdAt);
  const typeLabel = {
    analysis: t('content_badge_analysis'),
    news: t('content_badge_news'),
  }[article.type] || t('content_badge_article');

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {showType && <span className="font-bold text-copper">{typeLabel}</span>}
      {Number.isFinite(date.getTime()) && (
        <time dateTime={date.toISOString()} className="text-gray-600">
          {format.dateTime(date, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Athens' })}
        </time>
      )}
    </div>
  );
}

function LeadStory({ article }) {
  const summary = editorialPreview(article, 220);
  return (
    <ImageTopCard
      href={articleHref(article)}
      image={article.coverImage?.variants?.articleCover?.url || articleBannerImage(article)}
      imageAlt={article.bannerImageAltText || ''}
      imageFallback={defaultArticleImage(article)}
      imageClassName="aspect-[5/2] lg:aspect-video"
      imageSizes="(max-width: 1023px) 100vw, (max-width: 1280px) 40vw, 510px"
      className="group overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-copper"
    >
      <EditorialMeta article={article} />
      <h3 className="mt-2 text-xl font-bold leading-tight text-charcoal group-hover:text-copper sm:text-2xl">
        {article.title}
      </h3>
      {summary && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-gray-600">{summary}</p>}
    </ImageTopCard>
  );
}

function StoryList({ stories, label, href }) {
  const Headline = label ? 'h4' : 'h3';
  return (
    <div className="min-w-0 rounded-2xl border border-brand-border bg-white px-4">
      {label && (
        <h3 className="border-b border-brand-border text-lg font-bold text-charcoal">
          <Link href={href} className="flex min-h-11 items-center justify-between rounded-sm py-2 hover:text-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-copper">
            {label}<ArrowRightIcon aria-hidden="true" className="h-4 w-4 text-copper" />
          </Link>
        </h3>
      )}
      <ul className="divide-y divide-brand-border">
        {stories.map((article) => {
          const banner = articleBannerImage(article);
          const thumbnail = article.coverImage?.variants?.thumbnail?.url || (banner !== defaultArticleImage(article) && banner);
          return (
            <li key={article.id}>
              <Link
                href={articleHref(article)}
                className="group flex items-start gap-3 rounded-lg py-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-copper"
              >
                {thumbnail && <EditorialImage src={thumbnail} className="h-12 w-14 shrink-0 rounded-md object-cover xl:h-14 xl:w-16" />}
                <div className="min-w-0 flex-1">
                  <EditorialMeta article={article} showType={!label} />
                  <Headline className="mt-1 break-words text-sm font-semibold leading-snug text-charcoal group-hover:text-copper">
                    {article.title}
                  </Headline>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function HomeEditorial({ analysis, news, greekNews, worldNews, articles, loading, error, onRetry }) {
  const t = useTranslations('home');
  const lead = analysis || articles[0] || news[0] || greekNews[0] || worldNews[0];
  const groups = [
    { category: 'Ελλάδα', label: t('news_greece'), stories: greekNews },
    { category: 'Κόσμος', label: t('news_world'), stories: worldNews },
  ].map(group => ({ ...group, stories: group.stories.filter(article => article.id !== lead?.id) }))
    .filter(group => group.stories.length > 0);
  if (!groups.length) {
    const headlines = [...news, ...articles].filter(article => article.id !== lead?.id).slice(0, 3);
    if (headlines.length) groups.push({ stories: headlines });
  }

  return (
    <HomepageSection
      title={t('latest_content_title')}
      linkHref="/news"
      linkLabel={t('all_news')}
      additionalLinks={[{ href: '/analyses', label: t('all_analyses') }, { href: '/articles', label: t('all_articles') }]}
      loading={loading}
      error={error}
      onRetry={onRetry}
      items={lead ? [lead] : []}
      emptyTitle={t('empty_content_title')}
      emptyDescription={t('empty_content_description')}
      bgColor="bg-ivory"
      renderItems={([leadStory]) => (
        <div className={groups.length ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]' : 'max-w-2xl'}>
          <LeadStory key={leadStory.id} article={leadStory} />
          {groups.length > 0 && (
            <div className={`grid items-start gap-4 ${groups.length > 1 ? 'sm:grid-cols-2' : ''}`}>
              {groups.map(({ category, label, stories }) => (
                <StoryList key={category || 'latest'} label={label} href={category && `/news?${new URLSearchParams({ category })}`} stories={stories} />
              ))}
            </div>
          )}
        </div>
      )}
    />
  );
}
