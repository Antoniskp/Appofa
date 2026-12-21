'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { buildTikTokEmbedUrl, extractTikTokVideoId, isExpiredTikTokCover, TIKTOK_ORIGIN } from '@/lib/utils/tiktokEmbed';

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7 translate-x-0.5 fill-current" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function FallbackLink({ sourceUrl, thumbnailUrl, title, authorName, variant, className = '' }) {
  const tArticles = useTranslations('articles');
  const label = authorName || tArticles('watch_on_tiktok');

  if (variant === 'dark') {
    return (
      <div className={`${className} aspect-video bg-gray-900 flex items-center justify-center`}>
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-white underline text-sm"
        >
          {label}
        </a>
      </div>
    );
  }

  return (
    <div className={`${className} rounded-lg border border-gray-200 p-4 flex items-center gap-4 bg-gray-50`}>
      {thumbnailUrl && (
        <Image
          src={thumbnailUrl}
          alt={tArticles('tiktok_thumbnail')}
          width={192}
          height={192}
          className="w-24 h-24 object-cover rounded flex-shrink-0"
          loading="lazy"
        />
      )}
      <div className="flex-1 min-w-0">
        {title && <p className="text-sm font-semibold text-gray-900 line-clamp-2">{title}</p>}
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-1 text-sm text-blue-600 hover:text-blue-800 font-medium"
        >
          {label}
        </a>
      </div>
    </div>
  );
}

export default function TikTokEmbedPlayer({
  embedUrl,
  sourceUrl,
  title,
  authorName,
  thumbnailUrl,
  className = '',
  compact = false,
  rounded = true,
  fallbackVariant = 'card',
  maxWidth = 605,
  maxHeight = 740,
  iframeHeight = 740,
  placeholderMinHeight,
  showMeta = true,
  showSourceLink = true,
  previewWithoutCover = false,
}) {
  const tArticles = useTranslations('articles');
  const [playing, setPlaying] = useState(false);
  const [failedCover, setFailedCover] = useState(null);
  const [playerFailed, setPlayerFailed] = useState(false);
  const hasCover = thumbnailUrl && thumbnailUrl !== failedCover && !isExpiredTikTokCover(thumbnailUrl);
  const showPlayer = !playerFailed && (playing || (previewWithoutCover && !hasCover));
  const iframeRef = useRef(null);
  const previewRef = useRef(null);
  const restoreFocus = useRef(false);
  const videoId = extractTikTokVideoId(embedUrl, sourceUrl);
  const isPhotoUrl = /\/photo\/[a-zA-Z0-9_-]+/.test(sourceUrl || '');

  useEffect(() => {
    setPlaying(false);
    setPlayerFailed(false);
  }, [embedUrl, sourceUrl]);

  useEffect(() => {
    if (!showPlayer || !videoId) return;
    let isPhotoPost = false;

    function handlePlayerMessage({ origin, source, data }) {
      const iframe = iframeRef.current;
      if (!iframe || origin !== TIKTOK_ORIGIN || source !== iframe.contentWindow ||
          data?.['x-tiktok-player'] !== true) return;

      // Autoplay errors still allow manual playback inside the frame.
      if (data.type === 'onPlayerError' && [1001, 2001, 3001].includes(data.value?.errorCode)) {
        setPlayerFailed(true);
        return;
      }
      if (!playing || isPhotoUrl) return;
      if (data.type === 'onImageChange') isPhotoPost = true;
      if (!isPhotoPost && data.type === 'onStateChange' && data.value === 0) {
        restoreFocus.current = document.activeElement === iframe;
        setPlaying(false);
      }
    }

    window.addEventListener('message', handlePlayerMessage);
    return () => window.removeEventListener('message', handlePlayerMessage);
  }, [showPlayer, playing, videoId, isPhotoUrl]);

  useEffect(() => {
    if (!playing && restoreFocus.current) {
      restoreFocus.current = false;
      previewRef.current?.focus();
    }
  }, [playing]);

  if (!videoId || playerFailed) {
    return (
      <FallbackLink
        sourceUrl={sourceUrl}
        thumbnailUrl={hasCover ? thumbnailUrl : null}
        title={title}
        authorName={authorName}
        variant={fallbackVariant}
        className={className}
      />
    );
  }

  const frameStyle = {
    maxWidth: `${maxWidth}px`,
    width: '100%',
  };
  const previewStyle = {
    aspectRatio: '9 / 16',
    maxHeight: `${maxHeight}px`,
    minHeight: placeholderMinHeight ? `${placeholderMinHeight}px` : undefined,
  };
  const iframeStyle = {
    width: '100%',
    height: `clamp(560px, 178vw, ${iframeHeight}px)`,
    border: 'none',
  };
  const cornerClass = rounded ? 'rounded-lg' : '';

  return (
    <div className={className}>
      <div className="flex justify-center bg-black">
        {showPlayer ? (
          <div style={frameStyle}>
            <iframe
              ref={iframeRef}
              src={buildTikTokEmbedUrl(videoId, playing)}
              title={title || tArticles('tiktok_video')}
              style={iframeStyle}
              sandbox="allow-scripts allow-same-origin"
              allow="autoplay; encrypted-media; fullscreen"
            />
          </div>
        ) : (
          <div
            ref={previewRef}
            style={frameStyle}
            className={`relative bg-black overflow-hidden cursor-pointer ${cornerClass}`}
            role="button"
            tabIndex={0}
            aria-label={tArticles('play_tiktok_video')}
            onClick={() => setPlaying(true)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setPlaying(true);
              }
            }}
          >
            {hasCover ? (
              <Image
                src={thumbnailUrl}
                onError={() => setFailedCover(thumbnailUrl)}
                alt={title || tArticles('tiktok_video_thumbnail')}
                width={720}
                height={1280}
                sizes="(max-width: 768px) 100vw, 50vw"
                className="w-full object-cover"
                style={previewStyle}
                loading="lazy"
              />
            ) : (
              <div
                className="w-full flex items-center justify-center bg-gray-900"
                style={previewStyle}
              >
                <span className="text-white text-sm font-semibold tracking-wide">TikTok</span>
              </div>
            )}
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30">
              <div className="w-16 h-16 rounded-full bg-black/60 flex items-center justify-center text-white">
                <PlayIcon />
              </div>
              {!compact && showMeta && (title || authorName) && (
                <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/75 to-transparent">
                  {title && <p className="text-white text-sm font-medium line-clamp-2">{title}</p>}
                  {authorName && <p className="text-gray-300 text-xs mt-0.5">{authorName}</p>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {showSourceLink && sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-sm font-medium text-blue-700 hover:underline"
        >
          {tArticles('watch_on_tiktok')}
        </a>
      )}
    </div>
  );
}
