import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import EditorialImage from '@/components/EditorialImage';
import { articleBannerImage, defaultArticleImage } from '@/lib/utils/articleImage';
import { editorialPreview } from '@/lib/utils/editorialPreview';
import { idSlug } from '@/lib/utils/slugify';

function storyHref(article) {
  const section = article.type === 'news' ? 'news' : 'articles';
  return `/${section}/${idSlug(article.id, article.title)}`;
}

function StoryDate({ article, showTime = false }) {
  const format = useFormatter();
  const timestamp = article.newsApprovedAt || article.publishedAt || article.createdAt;
  const date = new Date(timestamp);
  if (!timestamp || !Number.isFinite(date.getTime())) return null;

  return (
    <time dateTime={date.toISOString()}>
      {format.dateTime(date, {
        day: 'numeric',
        month: 'short',
        ...(showTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
        timeZone: 'Europe/Athens',
      })}
    </time>
  );
}

export function EditorialLead({ article, heading: Heading = 'h2' }) {
  const t = useTranslations('home');
  const summary = editorialPreview(article, 220);
  const cover = article.coverImage?.variants?.articleCover?.url || articleBannerImage(article);
  const label = article.type === 'news'
    ? article.category || t('content_badge_news')
    : article.type === 'analysis' ? t('content_badge_analysis') : t('content_badge_article');

  return (
    <article className="min-w-0">
      <Link href={storyHref(article)} className="group block">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-700">{label}</p>
        <Heading className="mt-2 break-words text-left font-serif text-[clamp(1.875rem,4.1vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-charcoal group-hover:text-blue-700">
          {article.title}
        </Heading>
        {summary && <p className="mt-3 line-clamp-3 max-w-prose text-base leading-relaxed text-gray-700">{summary}</p>}
        <p className="mt-3 text-xs text-gray-600">
          <StoryDate article={article} showTime={article.type === 'news'} />
        </p>
        <EditorialImage src={cover} alt={article.bannerImageAltText || ''} className="mt-4 aspect-video w-full rounded-sm object-cover sm:aspect-[2/1]" />
      </Link>
    </article>
  );
}

export function EditorialHeadline({ article, heading: Heading = 'h3', thumbnail = false, showCategory = true }) {
  const t = useTranslations('articles');
  const banner = articleBannerImage(article);
  const image = article.sourceMeta?.thumbnailUrl || article.coverImage?.variants?.thumbnail?.url ||
    (banner !== defaultArticleImage(article) && banner);
  const video = ['youtube', 'tiktok'].includes(article.sourceProvider) &&
    (article.embedUrl || article.embedHtml || article.sourceUrl);

  return (
    <Link href={storyHref(article)} className="group flex min-h-11 items-start justify-between gap-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
          <span className="font-semibold tabular-nums text-blue-700"><StoryDate article={article} showTime={article.type === 'news'} /></span>
          {showCategory && article.category && <span>{article.category}</span>}
          {video && <span>{t('video')}</span>}
        </div>
        <Heading className="mt-1 break-words text-left font-serif text-lg font-bold leading-snug text-charcoal group-hover:text-blue-700 sm:text-xl">
          {article.title}
        </Heading>
      </div>
      {thumbnail && image && <EditorialImage src={image} className="h-14 w-20 shrink-0 rounded-sm object-cover sm:h-16 sm:w-24" />}
    </Link>
  );
}
