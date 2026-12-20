/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const mockCreate = jest.fn();
const mockFetchPreview = jest.fn();
const mockPush = jest.fn();
const mockPeople = jest.fn();
const mockOrganizations = jest.fn();
jest.mock('@/lib/api/persons', () => ({ personAPI: { search: mockPeople } }));
jest.mock('@/lib/api/organizations', () => ({ organizationAPI: { getAll: mockOrganizations } }));

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/ui/TagInput', () => () => null);
jest.mock('@/components/ui/CascadingLocationSelector', () => ({ onChange }) =>
  require('react').createElement('button', { type: 'button', id: 'select-test-location', onClick: () => onChange(8) }));
jest.mock('@/lib/api', () => ({
  articleAPI: { create: mockCreate },
  linkPreviewAPI: { fetch: mockFetchPreview },
}));

const VideoPostForm = require('../components/articles/VideoPostForm').default;
const firstUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const secondUrl = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
let root;
let container;

async function setUrl(url) {
  const field = container.querySelector('input[type="url"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, url);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  mockFetchPreview.mockImplementation(async (url) => ({
    success: true,
    data: { provider: 'youtube', url, title: url === firstUrl ? 'First video' : 'Second video' },
  }));
  mockCreate.mockResolvedValue({ success: true, data: { article: { id: 17 } } });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await act(async () => root.render(React.createElement(VideoPostForm)));
  await setUrl(firstUrl);
  await act(async () => jest.advanceTimersByTime(700));
  await act(async () => {
    const kind = container.querySelector('#video-kind');
    kind.value = 'news';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.resetAllMocks();
  jest.useRealTimers();
});

test('waits for the replacement preview and sends the selected location with the video', async () => {
  const publish = container.querySelector('button[type="submit"]');
  expect(publish.disabled).toBe(false);
  await setUrl(secondUrl);
  expect(publish.disabled).toBe(true);
  expect(container.textContent).not.toContain('First video');
  await act(async () => publish.click());
  expect(mockCreate).not.toHaveBeenCalled();

  await act(async () => jest.advanceTimersByTime(700));
  expect(publish.disabled).toBe(false);
  await act(async () => container.querySelector('#select-test-location').click());
  await act(async () => publish.click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    sourceUrl: secondUrl, title: 'Second video', locationId: 8,
  }));
  expect(mockPush).toHaveBeenCalledWith('/articles/17');
});

test('keeps the typed URL visible and blocks publishing if the replacement preview fails', async () => {
  mockFetchPreview.mockRejectedValueOnce(new Error('Preview unavailable'));
  await setUrl(secondUrl);
  await act(async () => jest.advanceTimersByTime(700));
  expect(container.querySelector('input[type="url"]').value).toBe(secondUrl);
  expect(container.querySelector('[role="alert"]').textContent).toBe('Preview unavailable');
  expect(container.querySelector('button[type="submit"]').disabled).toBe(true);
  expect(mockCreate).not.toHaveBeenCalled();
});

test('previews a Facebook Reel on demand and publishes it as a video post', async () => {
  const sourceUrl = 'https://www.facebook.com/reel/1234567890/';
  const embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(sourceUrl)}&show_text=false`;
  mockFetchPreview.mockResolvedValueOnce({
    success: true,
    data: { provider: 'facebook', url: sourceUrl, title: 'Public Facebook Reel', embedUrl },
  });
  await setUrl(sourceUrl);
  await act(async () => jest.advanceTimersByTime(700));

  expect(container.querySelector('iframe')).toBeNull();
  expect(container.querySelector(`a[href="${sourceUrl}"]`)).toBeTruthy();
  const playLabel = require('../messages/el.json').articles.play_facebook_video;
  await act(async () => container.querySelector(`button[aria-label="${playLabel}"]`).click());
  expect(container.querySelector('iframe').src).toBe(`${embedUrl}&autoplay=true`);

  await act(async () => container.querySelector('button[type="submit"]').click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    title: 'Public Facebook Reel', sourceProvider: 'facebook', sourceUrl, embedUrl, type: 'video',
  }));
});

test('publishes the selected person and party with a video', async () => {
  mockPeople.mockResolvedValue({ data: { users: [{ id: 11, slug: 'maria-riga', firstNameNative: 'Maria' }] } });
  mockOrganizations.mockResolvedValue({ organizations: [{ id: 22, slug: 'island-party', name: 'Island Party', type: 'party' }] });
  for (const [kind, query] of [['people', 'Maria'], ['organizations', 'Island Party']]) {
    const input = container.querySelector(`fieldset input[name="linked-news-${kind}"]`);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, query);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => jest.advanceTimersByTime(300));
    const choice = [...container.querySelectorAll('fieldset button')].find(button => button.textContent.includes(query));
    await act(async () => choice.click());
  }
  expect(mockOrganizations).toHaveBeenCalledWith({ search: 'Island Party', limit: 12, publicOnly: true });
  await act(async () => container.querySelector('button[type="submit"]').click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ personIds: [11], organizationIds: [22] }));
});
