'use client';

import { useState } from 'react';
import Image from 'next/image';
import { PlayIcon } from '@heroicons/react/24/solid';
import { useTranslations } from 'next-intl';
import { buildFacebookEmbedUrl, resolveFacebookVideo } from '@/lib/utils/facebookVideo';

export default function FacebookEmbedPlayer({ sourceUrl, embedUrl, title, thumbnailUrl, className = '' }) {
  const t = useTranslations('articles');
  const [playingUrl, setPlayingUrl] = useState(null);
  const [failedThumbnail, setFailedThumbnail] = useState(null);
  const video = resolveFacebookVideo(sourceUrl, embedUrl);
  if (!video) return null;

  const playerUrl = buildFacebookEmbedUrl(video);
  const videoTitle = title || t('facebook_video');

  return (
    <span className={`block overflow-hidden rounded-lg border border-gray-200 bg-gray-50 ${className}`}>
      {playerUrl && (
        <span className="block bg-black">
          <span className={`relative mx-auto block w-full ${video.isReel ? 'aspect-[9/16] max-w-80' : 'aspect-video'}`}>
            {playingUrl === playerUrl ? (
              <iframe
                src={`${playerUrl}&autoplay=true`}
                title={videoTitle}
                className="absolute inset-0 h-full w-full"
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : (
              <button
                type="button"
                aria-label={t('play_facebook_video', { title: videoTitle })}
                className="absolute inset-0 flex w-full items-center justify-center bg-gray-900 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-white"
                onClick={() => setPlayingUrl(playerUrl)}
              >
                {thumbnailUrl && failedThumbnail !== thumbnailUrl && (
                  <Image
                    src={thumbnailUrl}
                    alt=""
                    fill
                    sizes={video.isReel ? '320px' : '(max-width: 768px) 100vw, 768px'}
                    className="object-contain"
                    onError={() => setFailedThumbnail(thumbnailUrl)}
                  />
                )}
                <span className="relative grid h-14 w-14 place-items-center rounded-full bg-blue-700 text-white shadow hover:bg-blue-800">
                  <PlayIcon className="ml-0.5 h-7 w-7" aria-hidden="true" />
                </span>
              </button>
            )}
          </span>
        </span>
      )}
      <a
        href={video.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex px-4 py-3 text-sm font-medium text-blue-700 hover:underline"
      >
        {t('watch_on_facebook')}
      </a>
    </span>
  );
}
