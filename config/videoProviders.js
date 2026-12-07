const VIDEO_PROVIDER_NAMES = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
};

function isVideoProvider(provider) {
  return typeof provider === 'string' && Object.hasOwn(VIDEO_PROVIDER_NAMES, provider);
}

module.exports = { VIDEO_PROVIDER_NAMES, isVideoProvider };
