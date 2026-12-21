/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const VideoThumbnailCard = require('../components/articles/VideoThumbnailCard').default;
const { isExpiredTikTokCover } = require('../lib/utils/tiktokEmbed');

const signed = 'https://p16-common-sign.tiktokcdn-eu.com/cover.image?dr=10395&x-expires=1796299200&x-signature=abc';
const article = { id: 8, title: 'Video', type: 'video', sourceProvider: 'tiktok', bannerImageUrl: '/cover.jpg' };
let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  jest.spyOn(Date, 'now').mockReturnValue(1796299200000);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

test('skips expired signed covers before requesting an image and keeps the video link', async () => {
  expect(isExpiredTikTokCover(signed, 1796299199999)).toBe(false);
  await act(async () => root.render(React.createElement(VideoThumbnailCard, {
    article: { ...article, sourceMeta: { thumbnailUrl: signed } },
  })));
  const image = container.querySelector('img');
  expect(decodeURIComponent(image.src)).toContain('/cover.jpg');
  await act(async () => image.dispatchEvent(new Event('error')));
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('a').pathname).toContain('/videos/8');
});

test('tries a valid cover and switches to the banner if the CDN rejects it', async () => {
  const valid = signed.replace('1796299200', '1796299300');
  await act(async () => root.render(React.createElement(VideoThumbnailCard, {
    article: { ...article, sourceMeta: { thumbnailUrl: valid } },
  })));
  const image = container.querySelector('img');
  expect(decodeURIComponent(image.src)).toContain(valid);
  await act(async () => image.dispatchEvent(new Event('error')));
  expect(decodeURIComponent(container.querySelector('img').src)).toContain('/cover.jpg');
});
