/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const mockGetAll = jest.fn();
const mockReplace = jest.fn();
const mockParams = new URLSearchParams('personId=11&organizationId=22&tag=ferry');

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockParams,
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock('@/lib/api/articles', () => ({ articleAPI: { getAll: mockGetAll } }));
jest.mock('@/lib/api', () => ({ articleAPI: { getAll: mockGetAll } }));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({}) }));
jest.mock('@/hooks/useArticleCategoryCounts', () => ({ useArticleCategoryCounts: () => ({}) }));
jest.mock('@/components/ui/LocationFilterBreadcrumb', () => () => null);
jest.mock('@/components/articles/EditorialCategoryFilter', () => () => null);
jest.mock('@/components/articles/VideoThumbnailCard', () => ({ article }) => article.title);

const VideosPage = require('@/app/videos/page').default;
const ProfileRelatedVideos = require('@/components/articles/ProfileRelatedVideos').default;
const NewsProfileLinks = require('@/components/articles/NewsProfileLinks').default;
const video = {
  id: 5, type: 'video', title: 'Ferry debate',
  linkedPeople: [{ id: 11, slug: 'maria-riga', firstNameNative: 'Maria' }],
  linkedOrganizations: [{ id: 22, slug: 'island-party', name: 'Island Party' }],
};

let root, container;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  global.IntersectionObserver = class { observe() {} disconnect() {} };
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  mockGetAll.mockResolvedValue({ data: { articles: [video] } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.clearAllMocks();
});

test('video badges open public profiles', async () => {
  await act(async () => root.render(createElement(NewsProfileLinks, { article: video })));
  expect([...container.querySelectorAll('a')].map(a => a.getAttribute('href')))
    .toEqual(['/persons/maria-riga', '/organizations/island-party']);
});

test.each([{ personId: 11 }, { organizationId: 22 }])('profile shows recent videos and a filtered archive for %j', async (profile) => {
  await act(async () => root.render(createElement(ProfileRelatedVideos, profile)));
  expect(mockGetAll).toHaveBeenCalledWith({ ...profile, type: 'video', status: 'published', limit: 4, orderBy: 'publishedAt' });
  expect(container.textContent).toContain(video.title);
  expect(container.querySelector('a').getAttribute('href')).toBe(`/videos?${new URLSearchParams(profile)}`);
});

test('video archive combines profiles with tags and removes one filter at a time', async () => {
  await act(async () => root.render(createElement(VideosPage)));
  expect(mockGetAll).toHaveBeenCalledWith(expect.objectContaining({
    type: 'video', personId: '11', organizationId: '22', tag: 'ferry', page: 1,
  }));
  expect(container.textContent).toContain('Island Party');
  const remove = [...container.querySelectorAll('button')].find(button => button.textContent.includes('Maria'));
  await act(async () => remove.click());
  expect(mockReplace).toHaveBeenCalledWith('/videos?organizationId=22&tag=ferry', { scroll: false });
});
