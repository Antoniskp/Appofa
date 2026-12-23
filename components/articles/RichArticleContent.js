'use client';
/* eslint-disable @next/next/no-img-element -- Article body images are author-provided arbitrary URLs and retain their natural ratio. */

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { createContext, useContext, useEffect, useRef } from 'react';
import articleContents from '@/lib/utils/articleContents';
import { isArticleMediaUrl, isVideoLabel } from '@/lib/utils/articleMedia';
import ExpandablePhoto from '@/components/ui/ExpandablePhoto';
import ArticleContents from './ArticleContents';
import ArticleLinkCards from './ArticleLinkCards';
import articleLinks from '@/lib/utils/articleLinks';
import FacebookEmbedPlayer from './FacebookEmbedPlayer';
import { parseFacebookVideoUrl } from '@/lib/utils/facebookVideo';

const InsideArticleLink = createContext(false);

const toYouTubeEmbedUrl = (url) => {
  try {
    const parsed = new URL(url);

    if (parsed.hostname === 'youtu.be') {
      const id = parsed.pathname.replace('/', '').trim();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }

    if (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'youtube.com' || parsed.hostname === 'm.youtube.com') {
      const shortPath = parsed.pathname.split('/').filter(Boolean);
      const videoId = parsed.searchParams.get('v')
        || (shortPath[0] === 'shorts' ? shortPath[1] : null)
        || (shortPath[0] === 'embed' ? shortPath[1] : null);

      return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
    }

    return null;
  } catch {
    return null;
  }
};

const toVimeoEmbedUrl = (url) => {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'vimeo.com' && parsed.hostname !== 'www.vimeo.com' && parsed.hostname !== 'player.vimeo.com') return null;

    const segments = parsed.pathname.split('/').filter(Boolean);
    const id = segments[segments.length - 1];
    return id ? `https://player.vimeo.com/video/${id}` : null;
  } catch {
    return null;
  }
};

const headingStyles = ['text-3xl font-bold mt-6', 'text-2xl font-bold mt-5', 'text-xl font-semibold mt-4', 'text-lg font-semibold mt-3', 'text-base font-semibold mt-2', 'text-sm font-semibold mt-2'];
const headings = Object.fromEntries(headingStyles.map((style, index) => {
  const Heading = `h${index + 1}`;
  return [Heading, function ArticleHeading({ id, children }) {
    return <Heading id={id} tabIndex={id ? -1 : undefined} className={`${style} scroll-mt-6 break-words focus:outline-none target:rounded target:bg-blue-50`}>{children}</Heading>;
  }];
}));

function ArticleImage({ src, alt }) {
  const insideLink = useContext(InsideArticleLink);
  const safeSrc = (src || '').trim();
  if (!isArticleMediaUrl(safeSrc)) return null;

  const name = alt || 'Article image';
  const image = <img src={safeSrc} alt={name} className="w-full rounded-lg border border-gray-200" />;
  if (insideLink) return image;

  return (
    <span className="my-4 block">
      <ExpandablePhoto src={safeSrc} name={name} className="w-full rounded-lg">{image}</ExpandablePhoto>
      {alt && <span className="mt-2 block text-sm text-gray-500">{alt}</span>}
    </span>
  );
}

const components = {
  ...headings,
  'article-toc': ({ node }) => <ArticleContents headings={node.data.outline} />,
  'article-links': ({ node }) => <ArticleLinkCards links={node.data.links} />,
  p: ({ children }) => <p className="break-words">{children}</p>,
  strong: ({ children }) => <strong>{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-gray-300 pl-4 italic text-gray-700">{children}</blockquote>
  ),
  ul: ({ children }) => <ul className="list-disc pl-6 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-6 space-y-1">{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  code: ({ inline, children }) => {
    if (inline) {
      return <code className="bg-gray-100 rounded px-1 text-sm font-mono">{children}</code>;
    }
    return <code>{children}</code>;
  },
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg bg-gray-900 p-4 text-sm text-gray-100">{children}</pre>
  ),
  a: ({ href, children }) => {
    const safeHref = (href || '').trim();
    const childText = Array.isArray(children)
      ? children.filter((c) => typeof c === 'string').join('')
      : typeof children === 'string' ? children : '';

    if (isVideoLabel(childText)) {
      if (!isArticleMediaUrl(safeHref)) return null;
      if (parseFacebookVideoUrl(safeHref)) {
        return <FacebookEmbedPlayer sourceUrl={safeHref} className="my-4" />;
      }
      const youtubeEmbedUrl = toYouTubeEmbedUrl(safeHref);
      const vimeoEmbedUrl = toVimeoEmbedUrl(safeHref);

      if (youtubeEmbedUrl || vimeoEmbedUrl) {
        return (
          <div className="my-4">
            <div className="relative w-full overflow-hidden rounded-lg" style={{ paddingTop: '56.25%' }}>
              <iframe
                src={youtubeEmbedUrl || vimeoEmbedUrl}
                title="Embedded video"
                className="absolute left-0 top-0 h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        );
      }

      return (
        <video controls className="my-4 w-full rounded-lg">
          <source src={safeHref} />
          Your browser does not support video playback.
        </video>
      );
    }

    if (!isArticleMediaUrl(safeHref) && !safeHref.startsWith('#')) return <>{children}</>;

    return (
      <a
        href={safeHref}
        target={safeHref.startsWith('#') ? undefined : '_blank'}
        rel="noopener noreferrer"
        className="text-blue-600 hover:text-blue-800 underline break-all"
      >
        <InsideArticleLink.Provider value>{children}</InsideArticleLink.Provider>
      </a>
    );
  },
  img: ArticleImage,
  table: ({ children }) => (
    <div className="overflow-x-auto my-4">
      <table className="min-w-full border-collapse border border-gray-300 text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-gray-100">{children}</thead>,
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => <tr className="border-b border-gray-300">{children}</tr>,
  th: ({ children }) => (
    <th className="border border-gray-300 px-4 py-2 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border border-gray-300 px-4 py-2">{children}</td>,
};

export default function RichArticleContent({ content = '', showContents = true, articleId }) {
  const plugins = showContents ? [articleContents] : [];
  if (articleId) plugins.push([articleLinks, { articleId }]);
  const container = useRef(null);
  useEffect(() => {
    if (!showContents) return;
    // Article bodies arrive asynchronously; restore deep links after they render.
    const restoreSection = () => {
      let id;
      try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
      if (!id.startsWith('article-section-')) return;
      const target = document.getElementById(id);
      if (target && container.current?.contains(target)) {
        target.scrollIntoView({ block: 'start' });
        target.focus({ preventScroll: true });
      }
    };
    const frame = requestAnimationFrame(restoreSection);
    window.addEventListener('hashchange', restoreSection);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', restoreSection);
    };
  }, [content, showContents]);
  return (
    <div ref={container} className="space-y-2 text-gray-800 leading-relaxed">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={plugins} components={components}>
        {String(content || '')}
      </ReactMarkdown>
    </div>
  );
}
