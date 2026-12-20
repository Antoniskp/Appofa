export const TIKTOK_ORIGIN = 'https://www.tiktok.com';

export function extractTikTokVideoId(embedUrl, sourceUrl) {
  if (embedUrl) {
    const match = embedUrl.match(/\/(?:embed\/v2|player\/v1)\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
  }

  if (sourceUrl) {
    const match = sourceUrl.match(/\/(?:video|photo)\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
  }

  return null;
}

export function buildTikTokEmbedUrl(videoId, autoplay = true) {
  return `${TIKTOK_ORIGIN}/player/v1/${encodeURIComponent(videoId)}?autoplay=${autoplay ? 1 : 0}&rel=0`;
}

export function buildTikTokCreatorEmbedUrl(handle, locale, refreshAt) {
  // TikTok's Creator Profile Embed uses this frame for its avatar and metrics.
  const url = new URL(`https://www.tiktok.com/embed/@${encodeURIComponent(handle)}`);
  url.searchParams.set('lang', locale);
  if (refreshAt) url.searchParams.set('refresh', String(refreshAt));
  return url.href;
}
