/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const TikTokEmbedPlayer = require('../components/articles/TikTokEmbedPlayer').default;

const origin = 'https://www.tiktok.com';
const videoId = '1234567890123456789';
const sourceUrl = 'https://vm.tiktok.com/example/';
const legacyEmbed = `${origin}/embed/v2/${videoId}`;
let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function play(props) {
  await act(async () => root.render(React.createElement(TikTokEmbedPlayer, props)));
  expect(container.querySelector('iframe')).toBeNull();
  await act(async () => container.querySelector('[role="button"]').click());
  return container.querySelector('iframe');
}

test.each([null, 'https://example.com/expired.jpg'])('form shows a paused player for missing or broken cover %s', async thumbnailUrl => {
  await act(async () => root.render(React.createElement(TikTokEmbedPlayer, {
    sourceUrl, embedUrl: legacyEmbed, previewWithoutCover: true, thumbnailUrl,
  })));
  if (thumbnailUrl) {
    expect(container.querySelector('iframe')).toBeNull();
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
  }
  const url = new URL(container.querySelector('iframe').src);
  expect(url.pathname).toBe(`/player/v1/${videoId}`);
  expect(url.searchParams.get('autoplay')).toBe('0');
});

async function playerMessage(source, type, value, overrides) {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', {
      origin,
      source,
      data: { 'x-tiktok-player': true, type, value },
      ...overrides,
    }));
  });
}

test('returns to the play button when the active TikTok video ends', async () => {
  const iframe = await play({ sourceUrl, embedUrl: legacyEmbed });
  const playerUrl = new URL(iframe.src);
  expect(playerUrl.pathname).toBe(`/player/v1/${videoId}`);
  expect(playerUrl.searchParams.get('rel')).toBe('0');
  expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
  expect(iframe.getAttribute('allow')).toContain('fullscreen');
  expect(iframe.hasAttribute('allowfullscreen')).toBe(false);
  expect(container.querySelector('a').href).toBe(sourceUrl);
  const playerWindow = iframe.contentWindow;

  await playerMessage(playerWindow, 'onStateChange', 0, { origin: 'https://example.com' });
  await playerMessage(window, 'onStateChange', 0);
  await playerMessage(playerWindow, 'onStateChange', 2);
  expect(container.querySelector('iframe')).toBe(iframe);

  iframe.focus();
  await playerMessage(playerWindow, 'onStateChange', 0);
  expect(container.querySelector('iframe')).toBeNull();
  const playButton = container.querySelector('[role="button"]');
  expect(document.activeElement).toBe(playButton);
  await act(async () => playButton.click());
  expect(container.querySelector('iframe')).not.toBe(iframe);
});

test('preserves manual playback after autoplay denial and links out on a playback failure', async () => {
  const iframe = await play({ sourceUrl, embedUrl: legacyEmbed });
  await playerMessage(iframe.contentWindow, 'onPlayerError', { errorCode: 3002 });
  expect(container.querySelector('iframe')).toBe(iframe);
  await playerMessage(iframe.contentWindow, 'onPlayerError', { errorCode: 3001 });
  expect(container.querySelector('iframe')).toBeNull();
  expect(container.querySelector('a').href).toBe(sourceUrl);
});

test('keeps a slideshow open when its soundtrack ends', async () => {
  const iframe = await play({ sourceUrl, embedUrl: `${origin}/player/v1/${videoId}` });
  await playerMessage(iframe.contentWindow, 'onImageChange', 0);
  await playerMessage(iframe.contentWindow, 'onStateChange', 0);
  expect(container.querySelector('iframe')).toBe(iframe);
});
