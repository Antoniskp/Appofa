import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { EditorialHeadline, EditorialLead } from '@/components/articles/EditorialStories';
import HomepageSection from '@/components/HomepageSection';
import { getNewsCategoryHref } from '@/lib/utils/newsCategories';

function StoryList({ stories, label, href }) {
  return (
    <div className="min-w-0">
      {label && (
        <h3 className="font-serif text-2xl font-bold leading-tight text-charcoal">
          <Link href={href} className="flex min-h-11 items-center justify-between gap-2 hover:text-blue-700">
            {label}<ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-copper" />
          </Link>
        </h3>
      )}
      <ul className="divide-y divide-brand-border border-t border-brand-border">
        {stories.map((article) => (
          <li key={article.id}>
            <EditorialHeadline article={article} heading={label ? 'h4' : 'h3'} showCategory={!label} />
          </li>
        ))}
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
      editorialHeader
      renderItems={([leadStory]) => (
        <div className={groups.length ? 'grid items-start gap-6 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-8' : 'max-w-3xl'}>
          <EditorialLead article={leadStory} heading="h3" />
          {groups.length > 0 && (
            <div className="grid min-w-0 gap-4 border-t-2 border-charcoal pt-3 md:border-l md:border-t-0 md:border-brand-border md:pl-6 md:pt-0">
              {groups.map(({ category, label, stories }) => (
                <StoryList key={category || 'latest'} label={label} href={category && getNewsCategoryHref(category)} stories={stories} />
              ))}
            </div>
          )}
        </div>
      )}
    />
  );
}
