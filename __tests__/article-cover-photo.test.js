/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const ArticleCoverPhoto = require('../components/articles/ArticleCoverPhoto').default;

jest.mock('next/image', () => jest.requireActual('next/dist/shared/lib/image-external'));
jest.mock('next-intl', () => ({ useTranslations: () => (key) => key }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const article = {
  type: 'news',
  title: 'The Maldives after Kaani',
  bannerImageUrl: 'https://upload.wikimedia.org/example.jpg',
};

let container;
let root;

beforeEach(() => {
  const { document } = globalThis;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderCover(overrides = {}) {
  act(() => root.render(React.createElement(ArticleCoverPhoto, { article: { ...article, ...overrides } })));
}

function image() {
  return container.querySelector('img');
}

function failImage() {
  act(() => image().dispatchEvent(new Event('error')));
}

test('retries the same remote cover directly when the optimizer fails', () => {
  renderCover();
  expect(image().getAttribute('src')).toContain(`/_next/image?url=${encodeURIComponent(article.bannerImageUrl)}`);

  failImage();

  expect(image().getAttribute('src')).toBe(article.bannerImageUrl);
  expect(image().hasAttribute('srcset')).toBe(false);
  expect(image().closest('button')).not.toBeNull();

  failImage();

  expect(image().getAttribute('src')).toContain('news%20default.png');
  expect(image().closest('button')).toBeNull();
});

test('tries the available upload variant before showing the placeholder', () => {
  const cover = '/uploads/media/cover.webp';
  const thumbnail = '/uploads/media/thumbnail.webp';
  renderCover({
    bannerImageUrl: cover,
    coverImage: { variants: { articleCover: { url: cover }, thumbnail: { url: thumbnail } } },
  });
  expect(new URL(image().src).pathname).toBe(cover);

  failImage();

  expect(new URL(image().src).pathname).toBe(thumbnail);
});

test('uses the analysis placeholder when a legacy article has only the stored news default', () => {
  renderCover({ type: 'analysis', bannerImageUrl: '/images/branding/news%20default.png' });

  expect(image().getAttribute('src')).toContain('analysis-default.webp');
});
