const { logFailure } = require('../utils/logFailure');
/**
 * Link Preview Controller
 *
 * Fetches metadata (title, thumbnail, embed info) for supported video URLs.
 * Implements:
 *   - Domain allowlisting to prevent SSRF
 *   - oEmbed metadata fetching with OpenGraph fallback
 *   - DB-backed cache with configurable TTL (default 7 days)
 *   - Normalized response shape
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');
const { Op } = require('sequelize');
const { LinkPreviewCache } = require('../models');
const {
  FACEBOOK_ORIGIN, FACEBOOK_VIDEO_HOSTS, parseFacebookVideoUrl, buildFacebookEmbedUrl, resolveFacebookVideo
} = require('../../lib/utils/facebookVideo');

// Cache TTL: 7 days in milliseconds
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Request timeout: 8 seconds
const FETCH_TIMEOUT_MS = 8000;

// Max response body size: 512 KB
const MAX_BODY_BYTES = 512 * 1024;

// Retry delays for TikTok oEmbed intermittent failures (milliseconds)
const TIKTOK_RETRY_DELAYS_MS = [500, 1500, 3000];

/**
 * Truncate a string to fit within a database column limit.
 * Ensures the value doesn't exceed maxLen characters to prevent DB errors.
 */
const truncate = (str, maxLen = 2000) => {
  if (typeof str !== 'string') return str;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
};

/**
 * Allowed hostname sets by provider.
 * These are the only hostnames we will ever fetch oEmbed / pages from.
 */
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com'
]);

const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
  'm.tiktok.com',
  't.tiktok.com'
]);

const FACEBOOK_OEMBED_URL = 'https://graph.facebook.com/v27.0/oembed_video';

/**
 * Detect provider from a URL object.
 * Returns a supported provider or null.
 */
const detectProvider = (urlObj) => {
  const host = urlObj.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return 'youtube';
  if (TIKTOK_HOSTS.has(host)) return 'tiktok';
  if (FACEBOOK_VIDEO_HOSTS.has(host)) return 'facebook';
  return null;
};

/**
 * Validate that a URL:
 * 1. Is a valid URL string
 * 2. Uses https: or http: protocol
 * 3. Hostname is in a supported provider's allowlist
 * 4. Does not contain credentials (SSRF protection)
 *
 * Returns { urlObj, provider } on success, or throws an Error.
 */
const validateAndParseUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw Object.assign(new Error('URL is required.'), { statusCode: 400 });
  }

  let urlObj;
  try {
    urlObj = new URL(rawUrl.trim());
  } catch {
    throw Object.assign(new Error('Invalid URL format.'), { statusCode: 400 });
  }

  // Only allow http/https protocols (prevent file://, data://, etc.)
  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') {
    throw Object.assign(new Error('Only http and https URLs are supported.'), { statusCode: 400 });
  }

  // Prevent credentials in URL (SSRF risk)
  if (urlObj.username || urlObj.password) {
    throw Object.assign(new Error('URLs with credentials are not allowed.'), { statusCode: 400 });
  }

  // Prevent private/loopback IP addresses (basic SSRF protection)
  const hostname = urlObj.hostname.toLowerCase();
  const privatePatterns = [
    /^127\./,
    /^10\./,
    /^172\.(1[6-9]|2[0-9]|3[01])\./,
    /^192\.168\./,
    /^::1$/,
    /^localhost$/,
    /^0\.0\.0\.0$/,
    /^169\.254\./  // Link-local
  ];
  if (privatePatterns.some((p) => p.test(hostname))) {
    throw Object.assign(new Error('Private or loopback addresses are not allowed.'), { statusCode: 400 });
  }

  const provider = detectProvider(urlObj);
  if (!provider) {
    throw Object.assign(
      new Error('Only YouTube, TikTok, and Facebook video URLs are supported.'),
      { statusCode: 422 }
    );
  }
  if (provider === 'facebook' && !parseFacebookVideoUrl(urlObj)) {
    throw Object.assign(new Error('Paste a Facebook video or Reel link.'), { statusCode: 422 });
  }

  return { urlObj, provider };
};

/**
 * Extract a normalized URL key for caching.
 * Strips tracking parameters and normalises the URL.
 */
const normalizeUrl = (urlObj, provider) => {
  const u = new URL(urlObj.toString());

  if (provider === 'facebook') return parseFacebookVideoUrl(u).url;

  if (provider === 'youtube') {
    // Keep only the video ID parameter
    const videoId = extractYouTubeVideoId(u);
    if (videoId) {
      return `https://www.youtube.com/watch?v=${videoId}`;
    }
  }

  if (provider === 'tiktok') {
    // Normalize to www.tiktok.com and keep only path (strip query/hash)
    return `https://www.tiktok.com${u.pathname}`;
  }

  // Fallback: origin + pathname
  return `${u.origin}${u.pathname}`;
};

/**
 * Extract YouTube video ID from various URL formats.
 */
const extractYouTubeVideoId = (urlObj) => {
  const hostname = urlObj.hostname.toLowerCase();

  // youtu.be/<id>
  if (hostname === 'youtu.be') {
    return urlObj.pathname.slice(1).split('/')[0] || null;
  }

  // youtube.com/watch?v=<id>
  const v = urlObj.searchParams.get('v');
  if (v) return v;

  // youtube.com/embed/<id>
  const embedMatch = urlObj.pathname.match(/\/embed\/([^/?#]+)/);
  if (embedMatch) return embedMatch[1];

  // youtube.com/shorts/<id>
  const shortsMatch = urlObj.pathname.match(/\/shorts\/([^/?#]+)/);
  if (shortsMatch) return shortsMatch[1];

  // youtube.com/v/<id>
  const vMatch = urlObj.pathname.match(/\/v\/([^/?#]+)/);
  if (vMatch) return vMatch[1];

  return null;
};

/**
 * Build a safe YouTube embed URL from a video ID.
 */
const buildYouTubeEmbedUrl = (videoId) => {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`;
};

/**
 * Extract TikTok video ID from a URL object.
 * Handles standard URLs: https://www.tiktok.com/@user/video/<id>
 * Returns the video ID string or null.
 */
const extractTikTokVideoId = (urlObj) => {
  const videoMatch = urlObj.pathname.match(/\/(?:video|photo)\/(\d+)/);
  if (videoMatch) return videoMatch[1];
  return null;
};

/**
 * Build a TikTok embed URL from a video ID.
 * Uses TikTok's official /embed/v2/ endpoint.
 */
const buildTikTokEmbedUrl = (videoId) => {
  return `https://www.tiktok.com/embed/v2/${encodeURIComponent(videoId)}`;
};

/**
 * Perform an HTTP GET request with timeout and body size limit.
 * Only resolves URLs on the provider allowlists.
 *
 * @param {string} url - Must be a fully-qualified https:// URL on an allowed host.
 * @returns {Promise<string>} - Response body as string.
 */
const MAX_REDIRECTS = 5;

const safeFetch = (url, redirectCount = 0, includeUrl = false) => {
  return new Promise((resolve, reject) => {
    if (redirectCount >= MAX_REDIRECTS) {
      return reject(new Error('Too many redirects'));
    }

    let urlObj;
    try {
      urlObj = new URL(url);
    } catch {
      return reject(new Error('Invalid fetch URL'));
    }

    const facebookPage = urlObj.protocol === 'https:' && parseFacebookVideoUrl(urlObj);
    const facebookOEmbed = `${urlObj.origin}${urlObj.pathname}` === FACEBOOK_OEMBED_URL;
    const fetchHostAllowed = facebookPage || facebookOEmbed ||
      YOUTUBE_HOSTS.has(urlObj.hostname) || TIKTOK_HOSTS.has(urlObj.hostname);
    if (!fetchHostAllowed) {
      return reject(new Error(`Fetch blocked: ${urlObj.hostname} not in allowlist`));
    }

    if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') {
      return reject(new Error('Only http/https fetch supported'));
    }
    if (urlObj.username || urlObj.password || urlObj.port) {
      return reject(new Error('Fetch credentials and custom ports are not allowed'));
    }

    const lib = urlObj.protocol === 'https:' ? https : http;

    const req = lib.get(url, {
      timeout: FETCH_TIMEOUT_MS,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Appofa/1.0; +https://appofasi.gr)',
        'Accept': 'application/json, text/html'
      }
    }, (res) => {
      // Follow redirects, but only to allowed hosts
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
        const location = res.headers.location;
        if (location) {
          try {
            const redirectUrl = new URL(location, url);
            const rHost = redirectUrl.hostname.toLowerCase();
            const hostAllowed = facebookPage
              ? redirectUrl.protocol === 'https:' && parseFacebookVideoUrl(redirectUrl)
              : !facebookOEmbed && (
                YOUTUBE_HOSTS.has(rHost) || TIKTOK_HOSTS.has(rHost) ||
                rHost.endsWith('.youtube.com') || rHost.endsWith('.tiktok.com')
              );
            if (
              hostAllowed &&
              (redirectUrl.protocol === 'https:' || redirectUrl.protocol === 'http:')
            ) {
              res.resume?.();
              return resolve(safeFetch(redirectUrl.toString(), redirectCount + 1, includeUrl));
            }
          } catch {
            // ignore bad redirect
          }
        }
        res.resume?.();
        return reject(new Error(`Redirect to disallowed host`));
      }

      if (res.statusCode !== 200) {
        res.resume?.();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }

      let body = '';
      let bytes = 0;
      res.setEncoding?.('utf8');

      res.on('data', (chunk) => {
        bytes += Buffer.byteLength(chunk);
        if (bytes > (includeUrl ? 2 * 1024 * 1024 : MAX_BODY_BYTES)) {
          req.destroy();
          reject(new Error('Response body too large'));
          return;
        }
        body += chunk;
      });

      res.on('end', () => resolve(includeUrl ? { body, url } : body));
      res.on('error', reject);
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });
  });
};

/**
 * Fetch YouTube oEmbed metadata.
 */
const fetchYouTubeOEmbed = async (originalUrl) => {
  const oEmbedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(originalUrl)}&format=json`;
  const body = await safeFetch(oEmbedUrl);
  const data = JSON.parse(body);

  return {
    title: truncate(data.title) || null,
    authorName: truncate(data.author_name) || null,
    thumbnailUrl: data.thumbnail_url || null,
    providerName: data.provider_name || 'YouTube',
    providerUrl: data.provider_url || 'https://www.youtube.com'
  };
};

/**
 * Fetch TikTok oEmbed metadata.
 * Also attempts to extract videoId from the oEmbed HTML for shortlink support
 * (vm.tiktok.com) where the original URL path doesn't contain the video ID.
 */
const fetchTikTokOEmbed = async (originalUrl) => {
  const oEmbedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(originalUrl)}`;
  const body = await safeFetch(oEmbedUrl);
  const data = JSON.parse(body);

  // Try to extract video ID from oEmbed HTML data-video-id attribute.
  // This handles vm.tiktok.com shortlinks where the original URL has no ID.
  let extractedVideoId = /^\d+$/.test(data.embed_product_id || '') ? String(data.embed_product_id) : null;
  if (data.html) {
    const idMatch = data.html.match(/data-video-id=["'](\d+)["']/) || data.html.match(/\/player\/v1\/(\d+)/);
    if (idMatch) extractedVideoId = idMatch[1];
  }

  return {
    title: truncate(data.title) || null,
    authorName: truncate(data.author_name) || null,
    thumbnailUrl: data.thumbnail_url || null,
    providerName: data.provider_name || 'TikTok',
    providerUrl: data.provider_url || 'https://www.tiktok.com',
    embedHtml: data.html || null,
    videoId: extractedVideoId
  };
};

// Public page metadata is needed when oEmbed returns only player markup.
const parseTikTokPage = (body, videoId) => {
  const metadata = readOpenGraph(body);
  for (const match of body.matchAll(/<script\b[^>]*\bid=["'](?:__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE)["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const state = JSON.parse(match[1]);
      const detail = state.__DEFAULT_SCOPE__?.['webapp.video-detail'];
      const item = detail?.itemInfo?.itemStruct || state.ItemModule?.[videoId];
      if (item && String(item.id) === videoId) {
        const authorName = item.author?.nickname || item.author?.uniqueId;
        const shareTitle = detail?.itemInfo?.itemStruct === item && detail.statusCode === 0
          ? detail.shareMeta?.title?.trim() : null;
        return {
          title: truncate(item.desc?.trim() || metadata['og:description'] || (authorName ? `TikTok · ${authorName}` : shareTitle)),
          authorName: truncate(authorName),
          thumbnailUrl: item.video?.cover || item.video?.originCover || item.imagePost?.images?.[0]?.imageURL?.urlList?.[0] || metadata['og:image'] || null,
          videoId,
        };
      }
    } catch { /* Ignore non-JSON scripts. */ }
  }
  // Do not use generic page titles (login, captcha, or TikTok home page).
  if (!videoId || !(metadata['og:description'] || metadata['og:image'])) return {};
  return { title: truncate(metadata['og:description']) || null, thumbnailUrl: metadata['og:image'] || null, videoId };
};

function decodeHtml(value) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x[0-9a-f]+|#\d+);/gi, (entity) => {
    const named = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&#39;': "'" };
    const key = entity.toLowerCase();
    if (named[key]) return named[key];
    const code = key.startsWith('&#x') ? parseInt(key.slice(3), 16) : parseInt(key.slice(2), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function readOpenGraph(body) {
  const metadata = {};
  for (const tag of body.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = {};
    for (const attr of tag[0].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)) attrs[attr[1].toLowerCase()] = decodeHtml(attr[3]);
    const property = attrs.property || attrs.name;
    if (property?.startsWith('og:') && attrs.content) metadata[property] ??= attrs.content;
  }
  return metadata;
}

function facebookThumbnail(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.hostname.endsWith('.fbcdn.net') && url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

async function buildFacebookPreview(urlObj, originalUrl) {
  const source = parseFacebookVideoUrl(urlObj);
  let video = source;
  let title = null;
  let thumbnailUrl = null;
  try {
    const page = await safeFetch(source.url, 0, true);
    const delivered = parseFacebookVideoUrl(page.url);
    const metadata = readOpenGraph(page.body);
    const canonical = parseFacebookVideoUrl(metadata['og:url']);
    if (!source.videoId) video = delivered?.videoId ? delivered : canonical?.videoId ? canonical : source;
    if (video.videoId && (canonical?.videoId === video.videoId ||
        (delivered?.videoId === video.videoId && (metadata['og:type']?.startsWith('video') || metadata['og:video'])))) {
      const pageTitle = metadata['og:title']?.trim();
      title = truncate(pageTitle && !/^Facebook$/i.test(pageTitle) ? pageTitle : metadata['og:description']?.trim()) || null;
      thumbnailUrl = facebookThumbnail(metadata['og:image']);
    }
  } catch { /* A direct video link can still be embedded without metadata. */ }

  if (!video.videoId) {
    try {
      const endpoint = new URL(FACEBOOK_OEMBED_URL);
      endpoint.search = new URLSearchParams({ url: source.url, useiframe: 'true', omitscript: 'true' });
      const { html } = JSON.parse(await safeFetch(endpoint.href));
      const iframeSrc = html?.match(/<iframe\b[^>]*?\ssrc=(["'])(.*?)\1/i)?.[2];
      if (iframeSrc) video = resolveFacebookVideo(source.url, decodeHtml(iframeSrc));
    } catch { /* Keep the original share link when Facebook cannot resolve it. */ }
  }

  return {
    provider: 'facebook',
    url: originalUrl,
    title,
    authorName: null,
    thumbnailUrl,
    providerName: 'Facebook',
    providerUrl: FACEBOOK_ORIGIN,
    embedUrl: buildFacebookEmbedUrl(video),
    embedHtml: null,
  };
}

/**
 * Build the normalized preview response for a given URL.
 * Tries oEmbed first; never falls through to arbitrary URL fetching.
 */
const buildPreview = async (urlObj, provider, originalUrl) => {
  if (provider === 'facebook') return buildFacebookPreview(urlObj, originalUrl);

  const youtubeVideoId = provider === 'youtube' ? extractYouTubeVideoId(urlObj) : null;
  const youtubeEmbedUrl = youtubeVideoId ? buildYouTubeEmbedUrl(youtubeVideoId) : null;

  let meta = {};

  const directId = provider === 'tiktok' && extractTikTokVideoId(urlObj);
  const lookupUrl = directId ? normalizeUrl(urlObj, provider) : originalUrl;
  const fetchOEmbed = async () => {
    if (provider === 'youtube') {
      return fetchYouTubeOEmbed(originalUrl);
    } else if (provider === 'tiktok') {
      return fetchTikTokOEmbed(lookupUrl);
    }
    return {};
  };

  let lastErr = null;
  for (let attempt = 0; attempt <= TIKTOK_RETRY_DELAYS_MS.length; attempt++) {
    try {
      meta = await fetchOEmbed();
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (provider !== 'tiktok' || attempt >= TIKTOK_RETRY_DELAYS_MS.length) break;
      await new Promise((r) => setTimeout(r, TIKTOK_RETRY_DELAYS_MS[attempt]));
    }
  }

  if (lastErr) {
    if (provider === 'tiktok') {
      console.warn(`[link-preview] oEmbed fetch failed for ${originalUrl} after all retries: ${lastErr.message}`);
    } else {
      console.warn(`[link-preview] oEmbed fetch failed for ${originalUrl}: ${lastErr.message}`);
    }
  }

  if (provider === 'tiktok' && (!meta.title || !meta.thumbnailUrl || (!directId && !meta.videoId))) {
    try {
      const page = await safeFetch(lookupUrl, 0, true);
      const resolved = validateAndParseUrl(page.url);
      if (resolved.provider !== 'tiktok') throw new Error('Unexpected TikTok redirect');
      const videoId = extractTikTokVideoId(resolved.urlObj);
      if (videoId && directId && videoId !== directId) throw new Error('Unexpected TikTok video');
      const pageMeta = parseTikTokPage(page.body, videoId);
      if (videoId && !directId) {
        try {
          const canonicalMeta = await fetchTikTokOEmbed(normalizeUrl(resolved.urlObj, 'tiktok'));
          for (const [key, value] of Object.entries(canonicalMeta)) {
            if (!meta[key] && value) meta[key] = value;
          }
        } catch { /* Page metadata can still supply autocomplete. */ }
      }
      for (const [key, value] of Object.entries(pageMeta)) {
        if (!meta[key] && value) meta[key] = value;
      }
      if (videoId) meta.videoId = videoId;
    } catch (err) {
      logFailure('TikTok page metadata unavailable', err);
    }
  }

  // Compute TikTok embedUrl: prefer ID from URL path, fall back to ID from oEmbed HTML
  let tikTokEmbedUrl = null;
  if (provider === 'tiktok') {
    const tikTokVideoId = extractTikTokVideoId(urlObj) || meta.videoId || null;
    tikTokEmbedUrl = tikTokVideoId ? buildTikTokEmbedUrl(tikTokVideoId) : null;
  }

  return {
    provider,
    url: originalUrl,
    title: meta.title || null,
    authorName: meta.authorName || null,
    thumbnailUrl: meta.thumbnailUrl || null,
    providerName: meta.providerName || (provider === 'youtube' ? 'YouTube' : 'TikTok'),
    providerUrl: meta.providerUrl || (provider === 'youtube' ? 'https://www.youtube.com' : 'https://www.tiktok.com'),
    embedUrl: youtubeEmbedUrl || tikTokEmbedUrl || null,
    embedHtml: meta.embedHtml || null
  };
};

/**
 * Purge expired cache entries (best-effort, non-blocking).
 */
const purgeExpiredCache = () => {
  LinkPreviewCache.destroy({
    where: { expiresAt: { [Op.lt]: new Date() } }
  }).catch((err) => {
    logFailure('Preview cache purge failed', err);
  });
};

/**
 * POST /api/link-preview
 * Body: { url: string }
 * Returns: normalized preview JSON
 */
const getLinkPreview = async (req, res) => {
  try {
    const { url: rawUrl } = req.body;

    // Validate URL (throws on invalid/disallowed)
    let urlObj, provider;
    try {
      ({ urlObj, provider } = validateAndParseUrl(rawUrl));
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message
      });
    }

    const cacheKey = normalizeUrl(urlObj, provider);

    // Check DB cache (purge expired entries asynchronously)
    purgeExpiredCache();

    const cached = await LinkPreviewCache.findOne({
      where: {
        normalizedUrl: cacheKey,
        expiresAt: { [Op.gt]: new Date() }
      }
    });

    if (cached) {
      // For TikTok entries cached before embedUrl was introduced, derive it from
      // the normalized URL (which preserves the /video/<id> path for standard URLs).
      let resolvedEmbedUrl = cached.embedUrl;
      if (cached.provider === 'tiktok' && !resolvedEmbedUrl) {
        try {
          const cacheUrlObj = new URL(cacheKey);
          const videoId = extractTikTokVideoId(cacheUrlObj);
          if (videoId) {
            resolvedEmbedUrl = buildTikTokEmbedUrl(videoId);
            // Update the cache entry so future hits are correct (fire-and-forget)
            LinkPreviewCache.update(
              { embedUrl: resolvedEmbedUrl },
              { where: { normalizedUrl: cacheKey } }
            ).catch(() => {});
          }
        } catch {
          // ignore – leave resolvedEmbedUrl as null
        }
      }

      if (!cached.title || (cached.provider === 'tiktok' && (!resolvedEmbedUrl || !cached.thumbnailUrl))) {
        await LinkPreviewCache.destroy({
          where: { normalizedUrl: cacheKey }
        });
      } else {
        return res.status(200).json({
          success: true,
          data: {
            provider: cached.provider,
            url: rawUrl.trim(),
            title: cached.title,
            authorName: cached.authorName,
            thumbnailUrl: cached.thumbnailUrl,
            providerName: cached.providerName,
            providerUrl: cached.providerUrl,
            embedUrl: resolvedEmbedUrl,
            embedHtml: cached.embedHtml,
            cached: true
          }
        });
      }
    }

    // Fetch fresh preview
    const preview = await buildPreview(urlObj, provider, rawUrl.trim());

    // Upsert into cache
    const expiresAt = new Date(Date.now() + CACHE_TTL_MS);
    // A provider failure must not suppress autofill for the full cache TTL.
    if (preview.title && (provider !== 'tiktok' || (preview.thumbnailUrl && preview.embedUrl))) await LinkPreviewCache.upsert({
      normalizedUrl: cacheKey,
      provider: preview.provider,
      title: preview.title,
      authorName: preview.authorName,
      thumbnailUrl: preview.thumbnailUrl,
      providerName: preview.providerName,
      providerUrl: preview.providerUrl,
      embedUrl: preview.embedUrl,
      embedHtml: preview.embedHtml,
      expiresAt
    });

    return res.status(200).json({
      success: true,
      data: {
        ...preview,
        cached: false
      }
    });
  } catch (error) {
    logFailure('[link-preview] Unexpected error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch link preview.'
    });
  }
};

module.exports = {
  getLinkPreview,
  // Exported for testing
  validateAndParseUrl,
  normalizeUrl,
  buildPreview,
  extractYouTubeVideoId,
  buildYouTubeEmbedUrl,
  extractTikTokVideoId,
  buildTikTokEmbedUrl,
  detectProvider,
  YOUTUBE_HOSTS,
  TIKTOK_HOSTS,
  parseTikTokPage
};
