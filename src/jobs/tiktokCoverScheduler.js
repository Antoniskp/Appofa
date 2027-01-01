'use strict';
const { logFailure } = require('../utils/logFailure');

const { createHash } = require('node:crypto');
const axios = require('axios');
const sharp = require('sharp');
const { Op } = require('sequelize');
const { Article } = require('../models');
const { getStorageAdapter } = require('../services/storage');
const { buildPreview, validateAndParseUrl } = require('../controllers/linkPreviewController');

const BATCH_SIZE = 25;

async function downloadCover(src) {
  const url = new URL(src);
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/\.tiktokcdn(?:-eu|-us)?\.com$/i.test(url.hostname)) {
    throw new Error('Unsupported TikTok image host');
  }
  const { data } = await axios.get(url.href, {
    responseType: 'arraybuffer', maxRedirects: 0, maxContentLength: 5 * 1024 * 1024,
    timeout: 10000, signal: AbortSignal.timeout(15000),
  });
  const image = sharp(data, { limitInputPixels: 16000000 });
  const { format } = await image.metadata();
  if (!['jpeg', 'png', 'webp', 'heif', 'avif'].includes(format)) throw new Error('Unsupported cover format');
  return image.rotate().resize(800, 1000, { fit: 'inside', withoutEnlargement: true }).webp().toBuffer();
}

async function recoverCover(article) {
  const src = article.sourceMeta?.thumbnailUrl;
  const storage = getStorageAdapter();
  if (typeof src === 'string' && src.startsWith('/uploads/')) {
    if (!/^\/uploads\/tiktok-covers\/[a-f0-9]{64}\.webp$/.test(src)) return;
    if ((await storage.inspectFile(src.slice('/uploads/'.length))).size) return;
  }

  let buffer;
  const expiry = typeof src === 'string' && src.match(/[?&]x-expires=(\d+)/i);
  if (src && (!expiry || Number(expiry[1]) * 1000 > Date.now())) {
    try {
      buffer = await downloadCover(src);
    } catch { /* A revoked link can fail before its advertised expiry. */ }
  }
  if (!buffer) {
    const { urlObj, provider } = validateAndParseUrl(article.sourceUrl);
    if (provider !== 'tiktok') return;
    // The preview cache can outlive TikTok's signed URLs.
    const preview = await buildPreview(urlObj, provider, article.sourceUrl);
    if (!preview.thumbnailUrl) throw new Error('TikTok returned no cover');
    buffer = await downloadCover(preview.thumbnailUrl);
  }

  const storageKey = 'tiktok-covers/' + createHash('sha256').update(buffer).digest('hex') + '.webp';
  const { url } = await storage.saveFile({ buffer, storageKey });
  // An editor may have changed the source or metadata during the download.
  await Article.update({ sourceMeta: { ...article.sourceMeta, thumbnailUrl: url } }, {
    where: { id: article.id, updatedAt: article.updatedAt, sourceUrl: article.sourceUrl },
    silent: true,
  });
}

function startTikTokCoverScheduler() {
  let before;
  async function run() {
    let delay = 5 * 60 * 1000;
    try {
      const articles = await Article.findAll({
        where: {
          type: 'video', sourceProvider: 'tiktok', status: 'published',
          ...(before ? { id: { [Op.lt]: before } } : {}),
        },
        attributes: ['id', 'updatedAt', 'sourceUrl', 'sourceMeta'],
        order: [['id', 'DESC']], limit: BATCH_SIZE,
      });
      for (const article of articles) {
        try {
          await recoverCover(article);
        } catch (error) {
          console.warn('[TikTok covers] Will retry article', article.id, error.code || error.name);
        }
      }
      before = articles.length === BATCH_SIZE ? articles.at(-1).id : undefined;
      if (before) delay = 5000;
    } catch (error) {
      logFailure('[TikTok covers] Scan failed', error);
    } finally {
      setTimeout(run, delay).unref();
    }
  }
  void run();
}

module.exports = { startTikTokCoverScheduler, recoverCover };
