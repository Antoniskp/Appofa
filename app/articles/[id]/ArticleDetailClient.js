'use client';
import { editorialPreview } from '@/lib/utils/editorialPreview';

import { useParams, useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import ArticleCoverPhoto from '@/components/articles/ArticleCoverPhoto';
import { ShareIcon, BookmarkIcon, PrinterIcon, PencilSquareIcon } from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkIconSolid } from '@heroicons/react/24/solid';
import { bookmarkAPI } from '@/lib/api';
import CommentsThread from '@/components/comments/CommentsThread';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ToastProvider';
import { useFetchArticle } from '@/hooks/useFetchArticle';
import { usePermissions } from '@/hooks/usePermissions';
import RichArticleContent from '@/components/RichArticleContent';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { TooltipIconButton } from '@/components/ui/Tooltip';
import { idSlug } from '@/lib/utils/slugify';
import VideoEmbed from '@/components/articles/VideoEmbed';
import ReportButton from '@/components/ReportButton';
import ShareModal from '@/components/ui/ShareModal';
import { useTranslations, useLocale } from 'next-intl';
import { formatDate } from '@/lib/utils/formatDate';
import ArticleTaxonomyPills from '@/components/articles/ArticleTaxonomyPills';
import RelatedArticles from '@/components/articles/RelatedArticles';
import NewsProfileLinks from '@/components/articles/NewsProfileLinks';
import RelatedPolls from '@/components/polls/RelatedPolls';
import { useRegisterAnalysisArticlePath } from '@/components/layout/AnalysisArticleNavigation';
import { getArticleListPath } from '@/lib/utils/taxonomyLinks';

export default function ArticleDetailPage({ initialArticle = null }) {
  const tArticles = useTranslations('articles');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { addToast } = useToast();
  const { error: toastError } = useToast();
  const { article, loading, error } = useFetchArticle(params.id, initialArticle);
  const isAnalysis = article?.type === 'analysis';
  const isAnalysisDetail = isAnalysis &&
    Number(article.id) === parseInt(params.id, 10) && pathname?.startsWith('/articles/');
  useRegisterAnalysisArticlePath(isAnalysisDetail ? pathname : null);
  const { canEditArticle } = usePermissions();
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [bookmarkLoading, setBookmarkLoading] = useState(false);
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [commentSettings, setCommentSettings] = useState({
    commentsEnabled: true,
    commentsLocked: false,
  });

  const isVideo = article?.type === 'video';
  const breadcrumbLabel = tArticles({ analysis: 'analyses_title', video: 'videos', news: 'news' }[article?.type] || 'title');
  const breadcrumbHref = getArticleListPath(article?.type);

  const handleShare = () => {
    setShowShareModal(true);
  };

  const handleBookmark = () => {
    if (!user) {
      addToast(tArticles(isAnalysis ? 'analysis.login_to_bookmark' : 'login_to_bookmark'), { type: 'info' });
      return;
    }

    if (!article?.id || bookmarkLoading) return;

    setBookmarkLoading(true);
    bookmarkAPI.toggle('article', article.id)
      .then((response) => {
        setIsBookmarked(Boolean(response.data?.bookmarked));
        setBookmarkCount((prev) => (
          response.data?.bookmarked ? prev + 1 : Math.max(prev - 1, 0)
        ));
        addToast(
          response.data?.bookmarked ? tArticles(isAnalysis ? 'analysis.bookmarked' : 'bookmarked') : tArticles('bookmark_removed'),
          { type: 'success' }
        );
      })
      .catch((err) => {
        addToast(err.message || tArticles('bookmark_update_failed'), { type: 'error' });
      })
      .finally(() => {
        setBookmarkLoading(false);
      });
  };

  useEffect(() => {
    if (!user || !article?.id) {
      setIsBookmarked(false);
      return;
    }

    let isActive = true;
    bookmarkAPI.getStatus('article', article.id)
      .then((response) => {
        if (isActive) {
          setIsBookmarked(Boolean(response.data?.bookmarked));
        }
      })
      .catch(() => {
        if (isActive) {
          setIsBookmarked(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [user, article?.id]);

  useEffect(() => {
    if (!article?.id) {
      setBookmarkCount(0);
      return;
    }

    let isActive = true;
    bookmarkAPI.getCount('article', article.id)
      .then((response) => {
        if (isActive) {
          setBookmarkCount(response.data?.count || 0);
        }
      })
      .catch(() => {
        if (isActive) {
          setBookmarkCount(0);
        }
      });

    return () => {
      isActive = false;
    };
  }, [article?.id]);

  // Redirect old numeric-only URLs to canonical slug URLs
  useEffect(() => {
    if (!article) return;
    setCommentSettings({
      commentsEnabled: article.commentsEnabled !== false,
      commentsLocked: article.commentsLocked === true,
    });
    const isVideoType = article.type === 'video';
    const isOnVideosPath = pathname?.startsWith('/videos/');
    let basePath;
    if (article.type === 'news') {
      basePath = '/news';
    } else if (isVideoType && isOnVideosPath) {
      basePath = '/videos';
    } else {
      basePath = '/articles';
    }
    const canonical = idSlug(article.id, article.title);
    if (params.id !== canonical) {
      router.replace(`${basePath}/${canonical}${window.location.hash}`);
    }
  }, [article, params.id, router, pathname]);

  if (loading && !article) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <SkeletonLoader type="article" count={1} />
      </div>
    );
  }

  if (!article) {
    if (error) {
      toastError(error || tArticles('not_found'));
    }
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-red-600 mb-4">{tArticles('error_loading_single')}: {error || tArticles('not_found')}</p>
        <nav aria-label={tArticles('breadcrumb')} className="mt-4">
          <ol className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <li>
              <Link href={breadcrumbHref} className="text-blue-600 hover:text-blue-800">
                {breadcrumbLabel}
              </Link>
            </li>
            <li className="text-gray-400">/</li>
            <li className="text-gray-700">{tArticles('single_title')}</li>
          </ol>
        </nav>
      </div>
    );
  }

  const authorLabel = article.hideAuthor ? tCommon('anonymous') : (article.author?.username || tCommon('unknown'));

  return (
    <>
    <div className="bg-gray-50 min-h-screen py-8">
      <article className="max-w-4xl xl:has-[[data-article-contents]]:max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label={tArticles('breadcrumb')} className="mb-6">
          <ol className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <li>
              <Link href={breadcrumbHref} className="text-blue-600 hover:text-blue-800 inline-flex items-center gap-1">
                {isVideo && <span aria-hidden="true">←</span>}{breadcrumbLabel}
              </Link>
            </li>
            <li className="text-gray-400">/</li>
            <li className="text-gray-700">{article.title}</li>
          </ol>
        </nav>

        <div className="bg-white rounded-lg shadow-md overflow-clip">
          {/* For video articles: show video embed at the top, hide banner image */}
          {isVideo ? (
            <div className="p-4 sm:p-6 pb-0">
              <VideoEmbed article={article} autoplay={true} compact={false} />
            </div>
          ) : (
            <ArticleCoverPhoto article={article} />
          )}
          {(article.bannerImageCaption || article.bannerImageCredit) && (
            <div className="border-b border-gray-100 bg-gray-50 px-8 py-3 text-sm text-gray-600">
              {article.bannerImageCaption && <span>{article.bannerImageCaption}</span>}
              {article.bannerImageCredit && <span className="ml-2 text-gray-500">© {article.bannerImageCredit}</span>}
            </div>
          )}
          <div className="p-8">
            {/* Article Header */}
            <div className="mb-8">
              <div className="flex flex-wrap gap-2 mb-4">
                <ArticleTaxonomyPills article={article} size="md" />
                {article.status !== 'published' && (
                  <StatusBadge status={article.status} size="md" />
                )}
              </div>
              <h1 className="text-4xl font-bold mb-4">{article.title}</h1>

              <NewsProfileLinks article={article} />

              <div className="flex flex-wrap items-center gap-4 text-gray-600 text-sm border-b border-gray-200 pb-4">
                <div className="flex items-center">
                  <span className="font-medium">{tArticles('by')} {authorLabel}</span>
                </div>
                <span>•</span>
                <div>
                  <span>{tArticles('published_on')}: {formatDate(article.createdAt, locale)}</span>
                </div>
                {article.updatedAt !== article.createdAt && (
                  <>
                    <span>•</span>
                    <div>
                      <span>{tArticles('updated_on')}: {formatDate(article.updatedAt, locale)}</span>
                    </div>
                  </>
                )}
                <div className="ml-auto flex gap-2">
                  <TooltipIconButton
                    icon={ShareIcon}
                    tooltip={tArticles(isAnalysis ? 'analysis.share' : 'share_article')}
                    onClick={handleShare}
                  />
                  <div className="flex items-center gap-1">
                    <TooltipIconButton
                      icon={isBookmarked ? BookmarkIconSolid : BookmarkIcon}
                      tooltip={isBookmarked ? tArticles('remove_bookmark') : tArticles('save_bookmark')}
                      onClick={handleBookmark}
                      disabled={bookmarkLoading}
                      variant={isBookmarked ? 'primary' : 'default'}
                    />
                    {bookmarkCount > 0 && (
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                        {bookmarkCount}
                      </span>
                    )}
                  </div>
                  <TooltipIconButton
                    icon={PrinterIcon}
                    tooltip={tArticles('print')}
                    onClick={() => window.print()}
                  />
                  <ReportButton contentType="article" contentId={article.id} />
                  {canEditArticle(article) && (
                    <TooltipIconButton
                      icon={PencilSquareIcon}
                      tooltip={tArticles('edit')}
                      onClick={() => router.push(`/articles/${article.id}/edit`)}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Article Summary */}
            {article.summary && editorialPreview(article) && (
              <div className="mb-8">
                <p className="text-xl text-gray-700 italic border-l-4 border-blue-600 pl-4">
                  {editorialPreview(article)}
                </p>
              </div>
            )}

            {/* Video Embed (YouTube / TikTok) — only for non-video-type articles */}
            {!isVideo && <VideoEmbed article={article} />}

            {/* Article Content */}
            <div className="prose max-w-none mb-8">
              <RichArticleContent content={article.content} />
            </div>

            <CommentsThread
              entityType="article"
              entityId={article.id}
              commentsEnabled={commentSettings.commentsEnabled}
              commentsLocked={commentSettings.commentsLocked}
            />

            {/* Related content: newest first, then same-tag items, then newest as filler */}
            <RelatedArticles source={article} />
            <RelatedPolls source={article} limit={2} excludeSelf={false} />
          </div>
        </div>
      </article>

    </div>
      {showShareModal && (
        <ShareModal
          url={typeof window !== 'undefined' ? window.location.href : ''}
          title={article.title}
          shareText={tArticles(isAnalysis ? 'analysis.share_text' : 'share_text')}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </>
  );
}
