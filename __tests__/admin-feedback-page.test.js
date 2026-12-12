/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
jest.mock('next-intl', () => ({
  useTranslations: () => (key, values) => key + (values?.title ? ': ' + values.title : ''),
  useFormatter: () => ({ dateTime: date => date.toISOString(), number: String }),
}));
jest.mock('@/components/ProtectedRoute', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('@/components/admin/AdminLayout', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('@/hooks/useAdminQueues', () => ({
  useAdminQueues: () => ({ data: { '/admin/feedback': { count: 3 } } }),
}));
jest.mock('@/lib/api/platformFeedback', () => ({
  feedbackAPI: { list: jest.fn(), review: jest.fn(), remove: jest.fn() },
}));

const FeedbackReview = require('../app/admin/feedback/FeedbackReview').default;
const { feedbackAPI } = require('../lib/api/platformFeedback');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const submissions = ['First report', 'Second report', 'Third report'].map((title, index) => ({
  id: index + 1,
  title,
  status: 'pending',
  type: 'bug',
  isPrivate: false,
  published: false,
  createdAt: '2026-12-01T00:00:00Z',
  details: 'Details for ' + title,
}));

let container, root;

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, '', '/admin/feedback');
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const render = () => act(async () => root.render(React.createElement(FeedbackReview)));
const click = node => act(async () => node.click());
const detail = () => container.querySelector('#feedback-review-detail');
const row = id => container.querySelector('#feedback-row-' + id);

async function saveStatus(value) {
  await act(async () => {
    const status = detail().querySelector('select');
    status.value = value;
    status.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click(detail().querySelector('[type="submit"]'));
}

test('defaults to the oldest pending feedback and advances inline while the list refreshes', async () => {
  let finishRefresh;
  feedbackAPI.list.mockResolvedValueOnce({ items: submissions.slice(0, 2), hasMore: true });
  feedbackAPI.list.mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; }));
  feedbackAPI.review.mockResolvedValue({ status: 'reviewing', published: false });

  await render();
  expect(feedbackAPI.list).toHaveBeenCalledWith('review', { status: 'pending', sort: 'oldest', page: 1 });
  expect(container.querySelector('[aria-pressed="true"]').textContent).toBe('reviewTabs.pending3');
  expect(detail()).toBeNull();
  await click(row(1));
  expect(row(1).parentElement.contains(detail())).toBe(true);

  await saveStatus('reviewing');

  expect(feedbackAPI.review).toHaveBeenCalledWith(1, { status: 'reviewing', published: false });
  expect(row(1)).toBeNull();
  expect(row(2).parentElement.contains(detail())).toBe(true);
  expect(container.querySelector('[role="status"]').textContent).toBe('reviewSaved');
  await act(async () => finishRefresh({ items: submissions.slice(1), hasMore: false }));
  expect(row(3)).not.toBeNull();
});

test('advances to the next submission when the last visible row leaves a full page', async () => {
  feedbackAPI.list
    .mockResolvedValueOnce({ items: submissions.slice(0, 2), hasMore: true })
    .mockResolvedValueOnce({ items: [submissions[0], submissions[2]], hasMore: false });
  feedbackAPI.review.mockResolvedValue({ status: 'planned', published: false });

  await render();
  await click(row(2));
  await saveStatus('planned');

  expect(row(2)).toBeNull();
  expect(row(3).parentElement.contains(detail())).toBe(true);
});

test('keeps the All URL and requires confirmation before deleting from the desktop review panel', async () => {
  window.history.replaceState(null, '', '/admin/feedback?status=');
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  feedbackAPI.list.mockResolvedValue({ items: submissions, hasMore: false });
  feedbackAPI.remove.mockResolvedValue('');

  await render();
  expect(feedbackAPI.list).toHaveBeenCalledWith('review', { status: undefined, sort: 'newest', page: 1 });
  expect(container.querySelector('[aria-pressed="true"]').textContent).toBe('reviewTabs.all');
  await click(row(1));
  expect(detail().previousElementSibling.tagName).toBe('UL');

  const button = (parent, label) => [...parent.querySelectorAll('button')].find(node => node.textContent === label);
  await click(button(detail(), 'deleteFeedback'));
  let dialog = document.querySelector('[role="dialog"]');
  expect(dialog.textContent).toContain('confirmDelete: First report');
  await click(button(dialog, 'cancelDelete'));
  expect(feedbackAPI.remove).not.toHaveBeenCalled();

  await click(button(detail(), 'deleteFeedback'));
  dialog = document.querySelector('[role="dialog"]');
  await click(button(dialog, 'deleteFeedback'));
  expect(feedbackAPI.remove).toHaveBeenCalledWith(1);
  expect(row(1)).toBeNull();
  expect(detail().querySelector('h2').textContent).toBe('Second report');
  expect(container.querySelector('[role="status"]').textContent).toBe('feedbackDeleted');
});
