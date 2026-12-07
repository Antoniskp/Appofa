const FACEBOOK_ORIGIN = 'https://www.facebook.com';
const FACEBOOK_VIDEO_HOSTS = new Set([
  'facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'fb.watch', 'www.fb.watch',
]);
const PLAYER_URL = `${FACEBOOK_ORIGIN}/plugins/video.php`;
const VIDEO_ID = /^\d{1,32}$/;

function parseFacebookVideoUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!FACEBOOK_VIDEO_HOSTS.has(url.hostname) || !['https:', 'http:'].includes(url.protocol) ||
      url.username || url.password || url.port) return null;

  const path = url.pathname.replace(/\/$/, '');
  if (url.hostname === 'fb.watch' || url.hostname === 'www.fb.watch') {
    return /^\/[\w-]{1,100}$/.test(path) ? { url: `https://fb.watch${path}/` } : null;
  }
  if (/^\/share\/[rv]\/[\w-]{1,100}$/.test(path)) {
    return { url: `${FACEBOOK_ORIGIN}${path}/` };
  }

  const reelId = path.match(/^\/reels?\/(\d{1,32})$/)?.[1];
  if (reelId) return { url: `${FACEBOOK_ORIGIN}/reel/${reelId}/`, videoId: reelId, isReel: true };

  const videoId = path.match(/^\/(?:[\w.-]{1,100}\/)?videos\/(\d{1,32})$/)?.[1];
  if (videoId) return { url: `${FACEBOOK_ORIGIN}${path}/`, videoId };

  const queryId = url.searchParams.get('v');
  if (['/watch', '/watch/live', '/video.php', '/video/video.php'].includes(path) && VIDEO_ID.test(queryId || '')) {
    return { url: `${FACEBOOK_ORIGIN}/video.php?v=${queryId}`, videoId: queryId };
  }
  return null;
}

function buildFacebookEmbedUrl(video) {
  if (!video?.videoId) return null;
  const player = new URL(PLAYER_URL);
  player.searchParams.set('href', video.url);
  player.searchParams.set('show_text', 'false');
  return player.href;
}

function resolveFacebookVideo(sourceUrl, embedUrl) {
  const source = parseFacebookVideoUrl(sourceUrl);
  if (!source || source.videoId || !embedUrl) return source;

  try {
    const player = new URL(embedUrl);
    if (`${player.origin}${player.pathname}` === PLAYER_URL && !player.username && !player.password) {
      const target = parseFacebookVideoUrl(player.searchParams.get('href'));
      if (target?.videoId) return target;
    }
  } catch { /* The original share link can still be opened. */ }

  return source;
}

module.exports = { FACEBOOK_ORIGIN, FACEBOOK_VIDEO_HOSTS, parseFacebookVideoUrl, buildFacebookEmbedUrl, resolveFacebookVideo };
