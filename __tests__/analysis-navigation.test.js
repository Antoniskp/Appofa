/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockParams;
let mockUser;

jest.mock('next/navigation', () => ({
  useParams: () => mockParams,
  usePathname: () => `/articles/${mockParams.id}`,
  useRouter: () => mockRouter,
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, className }) => require('react').createElement('a', { href, className }, children),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/lib/api', () => ({
  articleAPI: { getById: jest.fn(), getAll: jest.fn(), delete: jest.fn(), update: jest.fn() },
  bookmarkAPI: { getCount: jest.fn().mockResolvedValue({ data: { count: 0 } }) },
  pollAPI: { getAll: jest.fn().mockResolvedValue({ data: [] }) },
  suggestionAPI: { getAll: jest.fn().mockResolvedValue({ data: [] }) },
  topicAPI: { getBySlug: jest.fn() },
}));
jest.mock('@/components/comments/CommentsThread', () => () => null);
jest.mock('@/components/RichArticleContent', () => () => null);
jest.mock('@/components/articles/RelatedArticles', () => () => null);
jest.mock('@/components/polls/RelatedPolls', () => () => null);
jest.mock('@/components/articles/ArticleForm', () => ({ onDelete, onSubmit }) => (
  require('react').createElement('div', null,
    require('react').createElement('button', { type: 'button', onClick: onDelete }, 'Confirm deletion'),
    require('react').createElement('button', { type: 'submit', onClick: () => onSubmit({ title: 'New title' }) }, 'Save'))
));

const { articleAPI, topicAPI } = require('@/lib/api');
const { ToastProvider } = require('@/components/ToastProvider');
const ArticleDetail = require('../app/articles/[id]/ArticleDetailClient').default;
const EditArticle = require('../app/articles/[id]/edit/page').default;
const TopicPage = require('../app/topics/[slug]/page').default;

const analysis = { id: 42, title: 'Housing Policy', type: 'analysis', status: 'published', createdAt: '2026-10-01' };

let container;
let root;

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
});

afterAll(() => {
  delete global.ResizeObserver;
});

beforeEach(() => {
  mockUser = null;
  mockRouter.push.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test.each([
  ['analysis', '/analyses', 'Αναλύσεις'],
  ['articles', '/articles', 'Άρθρα'],
])('links the %s detail breadcrumb to its section', async (type, href, label) => {
  mockParams = { id: '42-housing-policy' };
  const article = { ...analysis, type };
  articleAPI.getById.mockResolvedValueOnce({ success: true, data: { article } });

  await act(async () => {
    root.render(React.createElement(ToastProvider, null, React.createElement(ArticleDetail, { initialArticle: article })));
  });

  const breadcrumb = container.querySelector('article nav a');
  expect(breadcrumb.getAttribute('href')).toBe(href);
  expect(breadcrumb.textContent).toBe(label);
});

test('saving a video title opens its updated video URL directly', async () => {
  mockParams = { id: '42' };
  mockUser = { id: 5, role: 'editor' };
  const video = { ...analysis, type: 'video', authorId: 5 };
  articleAPI.getById.mockResolvedValueOnce({ success: true, data: { article: video } });
  articleAPI.update.mockResolvedValueOnce({ success: true, data: { article: { ...video, title: 'New title' } } });
  await act(async () => root.render(React.createElement(ToastProvider, null, React.createElement(EditArticle))));
  await act(async () => container.querySelector('button[type="submit"]').click());
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  expect(mockRouter.push).toHaveBeenCalledWith('/videos/42-new-title');
});

test('returns to Analyses after deleting an analysis from the edit page', async () => {
  mockParams = { id: '42' };
  mockUser = { id: 5, role: 'editor' };
  articleAPI.getById.mockResolvedValueOnce({ success: true, data: { article: { ...analysis, authorId: 5 } } });
  articleAPI.delete.mockResolvedValueOnce({ success: true });

  await act(async () => root.render(React.createElement(ToastProvider, null, React.createElement(EditArticle))));
  expect(container.querySelector('h1').textContent).toBe('Επεξεργασία ανάλυσης');
  expect(container.querySelector('a[href="/articles/42"]').textContent).toContain('Επιστροφή στην ανάλυση');

  await act(async () => container.querySelector('button').click());
  expect(articleAPI.delete).toHaveBeenCalledWith('42');
  expect(mockRouter.push).toHaveBeenCalledWith('/analyses');
});

test('shows published analyses on their tagged topic and links to the filtered index', async () => {
  mockParams = { slug: 'housing-policy' };
  topicAPI.getBySlug.mockResolvedValueOnce({ success: true, topic: { name: 'Housing policy', slug: 'housing-policy' } });
  articleAPI.getAll.mockImplementation(async ({ type }) => ({ data: { articles: type === 'analysis' ? [analysis] : [] } }));

  await act(async () => root.render(React.createElement(TopicPage)));

  const heading = [...container.querySelectorAll('h2')].find((item) => item.textContent === 'Αναλύσεις');
  const section = heading.closest('section');
  const links = [...section.querySelectorAll('a')].map((link) => link.getAttribute('href'));
  expect(links).toContain('/analyses?tag=Housing%20policy');
  expect(links).toContain('/articles/42-housing-policy');
  expect(articleAPI.getAll).toHaveBeenCalledWith(expect.objectContaining({ type: 'analysis', status: 'published', tag: 'Housing policy' }));
});
