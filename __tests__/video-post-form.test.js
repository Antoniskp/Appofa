/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement, KeyboardEvent */
jest.mock('@/components/map/LocationPickerMap', () => ({ onChange }) =>
  require('react').createElement('button', { type: 'button', id: 'place-pin',
    onClick: () => onChange({ lat: 38.0123456, lng: 23.75 }) }));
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

jest.mock('@/components/ui/CascadingLocationSelector', () => ({ onChange }) =>
  require('react').createElement('button', { type: 'button', id: 'select-test-location', onClick: () => onChange(8) }));
jest.mock('@/lib/api', () => ({
  tagAPI: { getSuggestions: async () => ({ tags: [{ name: 'Ferries' }] }) },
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
  await act(async () => container.querySelector('button[aria-controls^="article-map-"]').click());
  await act(async () => container.querySelector('#place-pin').click());
  await act(async () => publish.click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    sourceUrl: secondUrl, title: 'Second video', mapLat: 38.012346, mapLng: 23.75, locationId: 8,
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

async function typeEntry(text) {
  const input = container.querySelector('input[role="combobox"]');
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => jest.advanceTimersByTime(300));
  return input;
}

async function press(input, key) {
  await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
}

test('combines tags, people and parties in one field and keeps IDs separate', async () => {
  mockPeople.mockResolvedValue({ data: { users: [{ id: 11, slug: 'maria-riga', firstNameNative: 'Maria' }] } });
  mockOrganizations.mockResolvedValue({ organizations: [{ id: 11, slug: 'island-party', name: 'Island Party', type: 'party' }] });
  const input = await typeEntry('#Fer');
  await press(input, 'ArrowDown');
  await press(input, 'Enter');
  await typeEntry('#Travel, travel, #Sea');
  await press(input, 'Enter');
  expect(mockPeople).not.toHaveBeenCalled();

  const shortcut = [...container.querySelectorAll('button')].find(button => button.textContent.includes('+ @'));
  await act(async () => shortcut.click());
  expect(input.value).toBe('@');
  await typeEntry('@Maria');
  expect(container.querySelectorAll('[role="option"]')).toHaveLength(2);
  await press(input, 'ArrowDown');
  await press(input, 'Enter');
  await typeEntry('@Island');
  expect(mockOrganizations).toHaveBeenCalledWith({ countryCode: 'GR', search: 'Island', limit: 8, publicOnly: true });
  const remaining = container.querySelectorAll('[role="option"]');
  expect(remaining).toHaveLength(1);
  await act(async () => remaining[0].click());
  expect(container.textContent).toContain('@Island Party');
  expect(container.textContent).toContain('@Maria');
  await act(async () => container.querySelector('button[type="submit"]').click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    tags: ['Ferries', 'Travel', 'Sea'], personIds: [11], organizationIds: [11],
  }));
});

test('unselected mentions never become tags on Enter, paste or blur', async () => {
  mockPeople.mockResolvedValue({ data: { users: [] } });
  mockOrganizations.mockResolvedValue({ organizations: [] });
  const input = await typeEntry('@Unknown');
  await press(input, 'Enter');
  await typeEntry('@Missing, #Boats, @Unknown');
  await act(async () => input.blur());
  await act(async () => container.querySelector('button[type="submit"]').click());
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    tags: ['Boats'], personIds: [], organizationIds: [],
  }));
});

test('late results cannot replace a newer search and a failed lookup leaves other matches usable', async () => {
  let finish;
  mockPeople.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockRejectedValueOnce(new Error('Unavailable'));
  mockOrganizations.mockResolvedValueOnce({ organizations: [] }).mockResolvedValueOnce({
    organizations: [{ id: 33, slug: 'ferries', type: 'company', name: 'Ferries' }],
  });
  await typeEntry('@Maria');
  await typeEntry('@Fer');
  await act(async () => finish({ data: { users: [{ id: 11, slug: 'maria-riga', firstNameNative: 'Maria' }] } }));
  expect(container.textContent).not.toContain('Maria');
  const option = container.querySelector('[role="option"]');
  expect(option.textContent).toContain('Ferries');
  await act(async () => option.click());
  expect(container.textContent).toContain('@Ferries');
});
