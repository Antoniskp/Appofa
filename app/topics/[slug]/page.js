'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { ArrowLeftIcon, DocumentTextIcon, NewspaperIcon, ChatBubbleLeftRightIcon, ChartBarIcon, LinkIcon, PlusIcon, VideoCameraIcon } from '@heroicons/react/24/outline';
import { articleAPI, pollAPI, suggestionAPI, topicAPI } from '@/lib/api';
import ArticleCard from '@/components/articles/ArticleCard';
import VideoThumbnailCard from '@/components/articles/VideoThumbnailCard';
import PollCard from '@/components/polls/PollCard';
import SuggestionCard from '@/components/SuggestionCard';
import EmptyState from '@/components/ui/EmptyState';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import TopicFollowButton from '@/components/topics/TopicFollowButton';
import PositionsPanel from '@/components/positions/PositionsPanel';

function Section({ title, icon: Icon, href, children, count, action }) {
  const t = useTranslations('topics');
  const format = useFormatter();
  return (
    <section className="mb-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-5 w-5 text-gray-500 shrink-0" />
          <h2 className="text-xl font-semibold text-gray-900 truncate">{title}</h2>
          {typeof count === 'number' && (
            <span className="text-sm text-gray-500">({format.number(count)})</span>
          )}
        </div>
        {(href || action) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {href && (
              <Link href={href} className="text-sm font-medium text-blue-600 hover:text-blue-700">
                {t('viewAll')}
              </Link>
            )}
            {action}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

function ExternalLinkCard({ link }) {
  const t = useTranslations('topics');
  const providerLabel = link.provider === 'x' ? 'X' : link.provider === 'twitter' ? 'Twitter' : link.provider;
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      className="bg-white border border-gray-200 rounded-lg overflow-hidden hover:shadow-md transition flex flex-col"
    >
      {link.thumbnailUrl ? (
        <Image
          src={link.thumbnailUrl}
          alt={link.title || t('externalLink')}
          width={1280}
          height={720}
          sizes="(max-width: 768px) 100vw, 50vw"
          className="h-36 w-full object-cover bg-gray-100"
          loading="lazy"
        />
      ) : (
        <div className="h-28 bg-gray-100 flex items-center justify-center text-sm font-medium text-gray-500">
          {providerLabel || t('externalLink')}
        </div>
      )}
      <div className="p-4 flex flex-col flex-1">
        <div className="text-xs font-semibold uppercase text-purple-700 mb-2">{providerLabel || t('website')}</div>
        <h3 className="text-sm font-semibold text-gray-900 line-clamp-2">
          {link.title || link.url}
        </h3>
        {link.description && (
          <p className="text-sm text-gray-600 mt-2 line-clamp-3">{link.description}</p>
        )}
      </div>
    </a>
  );
}

export default function TopicDetailPage() {
  const t = useTranslations('topics');
  const tVideos = useTranslations('videos');
  const tArticles = useTranslations('articles');
  const format = useFormatter();
  const params = useParams();
  const slug = params?.slug ? decodeURIComponent(params.slug) : '';
  const [topic, setTopic] = useState(null);
  const [articles, setArticles] = useState({ items: [], total: 0 });
  const [analyses, setAnalyses] = useState({ items: [], total: 0 });
  const [videos, setVideos] = useState({ items: [], total: 0 });
  const [polls, setPolls] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    topicAPI.getBySlug(slug)
      .then(async (topicRes) => {
        if (!topicRes?.success || !topicRes.topic) {
          if (!cancelled) setError('notFound');
          return;
        }
        const topicData = topicRes.topic;
        const tag = topicData.tagName || topicData.name;
        const [articleRes, newsRes, analysisRes, videoRes, pollRes, suggestionRes] = await Promise.all([
          articleAPI.getAll({ tag, status: 'published', type: 'articles', limit: 6 }),
          articleAPI.getAll({ tag, status: 'published', type: 'news', limit: 6 }),
          articleAPI.getAll({ tag, status: 'published', type: 'analysis', limit: 6 }),
          articleAPI.getAll({ tag, status: 'published', type: 'video', limit: 6 }),
          pollAPI.getAll({ tag, limit: 6 }),
          suggestionAPI.getAll({ tag, limit: 6 }),
        ]);
        if (cancelled) return;

        const articleItems = articleRes?.data?.articles || [];
        const newsItems = newsRes?.data?.articles || [];
        const analysisItems = analysisRes?.data?.articles || [];
        const videoItems = videoRes?.data?.articles || [];
        setTopic(topicData);
        setArticles({
          items: [...newsItems, ...articleItems].slice(0, 6),
          total: (newsRes?.data?.pagination?.total ?? newsItems.length) +
            (articleRes?.data?.pagination?.total ?? articleItems.length),
        });
        setAnalyses({ items: analysisItems, total: analysisRes?.data?.pagination?.total ?? analysisItems.length });
        setVideos({ items: videoItems, total: videoRes?.data?.pagination?.total ?? videoItems.length });
        setPolls(pollRes?.data || []);
        setSuggestions(suggestionRes?.data || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.status === 404 ? 'notFound' : 'detailError');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const topicTagQuery = encodeURIComponent(topic?.tagName || topic?.name || '');

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container">
          <div className="mb-8">
            <div className="h-5 w-28 bg-gray-200 rounded animate-pulse mb-4" />
            <div className="h-10 w-72 bg-gray-200 rounded animate-pulse mb-3" />
            <div className="h-5 w-full max-w-2xl bg-gray-200 rounded animate-pulse" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <SkeletonLoader type="card" count={6} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !topic) {
    return (
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container">
          <Link href="/topics" className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 mb-6">
            <ArrowLeftIcon className="h-4 w-4" />
            {t('label')}
          </Link>
          <EmptyState type="error" title={t(error || 'notFound')} />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="app-container">
        <Link href="/topics" className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 mb-6">
          <ArrowLeftIcon className="h-4 w-4" />
          {t('label')}
        </Link>

        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-3 text-sm text-purple-700 font-medium">
            <span className="rounded-full bg-purple-50 px-3 py-1">{t('singular')}</span>
            <span>{t('linkedItems', { count: topic.count || 0 })}</span>
          </div>
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold text-gray-900 mb-3">{topic.name}</h1>
              <p className="text-gray-600 max-w-3xl">
                {topic.description || t('detailDescription')}
              </p>
            </div>
            <TopicFollowButton topic={topic} onChange={setTopic} className="shrink-0" />
          </div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
            <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{format.number(articles.total)}</div>
              <div className="text-sm text-gray-500">{t('articlesAndNews')}</div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{format.number(topic.counts?.poll || 0)}</div>
              <div className="text-sm text-gray-500">{t('polls')}</div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{format.number(topic.counts?.suggestion || 0)}</div>
              <div className="text-sm text-gray-500">{t('suggestions')}</div>
            </div>
          </div>
        </header>

        {topic.id != null && <PositionsPanel key={topic.id} topicId={topic.id} />}
        {topic.externalLinks?.length > 0 && (
          <Section title={t('externalLinks')} icon={LinkIcon} count={topic.externalLinks.length}>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {topic.externalLinks.map((link) => (
                <ExternalLinkCard key={link.id || link.url} link={link} />
              ))}
            </div>
          </Section>
        )}

        <Section
          title={tVideos('title')}
          icon={VideoCameraIcon}
          href={videos.total > 0 ? `/videos?tag=${topicTagQuery}` : undefined}
          count={videos.total}
          action={
            <Link
              href={`/videos/new?topic=${encodeURIComponent(topic.slug)}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-purple-200 bg-white px-3 py-2 text-sm font-semibold text-purple-700 hover:bg-purple-50"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              {t('addVideo')}
            </Link>
          }
        >
          {videos.items.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {videos.items.map((video) => (
                <VideoThumbnailCard key={video.id} article={video} />
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600">{t('emptyVideos')}</p>
          )}
        </Section>

        {analyses.items.length > 0 && (
          <Section title={tArticles('analyses_title')} icon={DocumentTextIcon} href={`/analyses?tag=${topicTagQuery}`} count={analyses.total}>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {analyses.items.map((analysis) => <ArticleCard key={analysis.id} article={analysis} variant="grid" />)}
            </div>
          </Section>
        )}

        <Section
          title={t('articlesAndNews')}
          icon={NewspaperIcon}
          href={`/articles?tag=${topicTagQuery}`}
          count={articles.total}
        >
          {articles.items.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {articles.items.map((article) => (
                <ArticleCard key={article.id} article={article} variant="grid" />
              ))}
            </div>
          ) : (
            <EmptyState type="empty" title={t('emptyArticles')} description={t('emptyArticlesDescription')} />
          )}
        </Section>

        <Section
          title={t('polls')}
          icon={ChartBarIcon}
          href={`/polls?tag=${topicTagQuery}`}
          count={topic.counts?.poll || 0}
        >
          {polls.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {polls.map((poll) => (
                <PollCard key={poll.id} poll={poll} variant="grid" />
              ))}
            </div>
          ) : (
            <EmptyState type="empty" title={t('emptyPolls')} description={t('emptyPollsDescription')} />
          )}
        </Section>

        <Section
          title={t('suggestions')}
          icon={ChatBubbleLeftRightIcon}
          href={`/suggestions?tag=${topicTagQuery}`}
          count={topic.counts?.suggestion || 0}
        >
          {suggestions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {suggestions.map((suggestion) => (
                <SuggestionCard key={suggestion.id} suggestion={suggestion} />
              ))}
            </div>
          ) : (
            <EmptyState type="empty" title={t('emptySuggestions')} description={t('emptySuggestionsDescription')} />
          )}
        </Section>
      </div>
    </div>
  );
}
