/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { commentAPI } = require('../lib/api');
const labels = require('../messages/el.json').commentThread;
const CommentsThread = require('../components/comments/CommentsThread').default;

jest.mock('@/lib/api', () => ({ commentAPI: { getComments: jest.fn() } }));
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1, role: 'viewer' }, loading: false }) }));
jest.mock('@/components/ReportButton', () => () => null);
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));
jest.mock('@/components/ui/LoginLink', () => () => null);
jest.mock('../components/comments/CommentForm', () => function TestCommentForm({ parentId = null, onSuccess }) {
  return require('react').createElement('button', {
    onClick: () => onSuccess({ id: 30, parentId, authorId: 1, status: 'visible', body: 'Just posted' }),
  }, parentId ? 'Submit reply' : 'Submit comment');
});

const row = (id, parentId = null) => ({ id, parentId, authorId: 2, status: 'visible', body: `Comment ${id}` });
const response = (comments, { nextCursor = null, locked = false } = {}) => ({
  data: { comments, totalCount: comments.length, nextCursor, permissions: { enabled: true, locked } },
});

let container;
let root;
const button = (label) => [...container.querySelectorAll('button')].find(item => item.textContent === label);
const render = () => act(async () => root.render(React.createElement(CommentsThread, { entityType: 'article', entityId: 1 })));

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState(null, '', '/articles/1');
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  commentAPI.getComments.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it('renders newest comments first without toSorted or mutating the response', async () => {
  const comments = [row(1), row(3), row(2)];
  Object.defineProperty(comments, 'toSorted', { value: undefined });
  commentAPI.getComments.mockResolvedValueOnce(response(Object.freeze(comments)));
  await render();
  expect([...container.querySelectorAll('article[id]')].map(item => item.id))
    .toEqual(['comment-3', 'comment-2', 'comment-1']);
});

it('opens and focuses a linked reply inside a collapsed branch', async () => {
  const branch = [row(1), row(2, 1), row(3, 1), row(4, 1), row(5, 1)];
  commentAPI.getComments.mockResolvedValueOnce(response([row(10), ...branch]));
  await render();
  expect(container.querySelector('#comment-5')).toBeNull();

  await act(async () => {
    window.history.replaceState(null, '', '/articles/1#comment-5');
    window.dispatchEvent(new Event('hashchange'));
  });
  const target = container.querySelector('#comment-5');
  expect(document.activeElement).toBe(target);
  expect(target.firstElementChild.className).toContain('bg-blue-50');
  expect(commentAPI.getComments).toHaveBeenCalledTimes(1);
});

it('loads the linked branch when a reply is outside the current page and deduplicates later pages', async () => {
  commentAPI.getComments
    .mockResolvedValueOnce(response([row(10)], { nextCursor: 10 }))
    .mockResolvedValueOnce(response([row(10), row(1), row(2, 1)], { nextCursor: 10 }))
    .mockResolvedValueOnce(response([row(1), row(2, 1)]));
  await render();
  await act(async () => {
    window.history.replaceState(null, '', '/articles/1#comment-2');
    window.dispatchEvent(new Event('hashchange'));
  });
  expect(commentAPI.getComments.mock.calls[1][2].targetId).toBe(2);
  expect(document.activeElement.id).toBe('comment-2');

  await act(async () => button(labels.load_more).click());
  expect(commentAPI.getComments.mock.calls[2][2].before).toBe(10);
  expect(container.querySelectorAll('#comment-2')).toHaveLength(1);
});

it('keeps the thread readable when locked and removes the composers and reply actions', async () => {
  commentAPI.getComments.mockResolvedValueOnce(response([row(1)], { locked: true }));
  await render();
  expect(container.querySelector('#comment-1')).not.toBeNull();
  expect(button(labels.reply)).toBeUndefined();
  expect(button('Submit comment')).toBeUndefined();
});

it('shows a newly posted reply in place without reloading or collapsing the branch', async () => {
  commentAPI.getComments.mockResolvedValueOnce(response([row(1), row(2, 1), row(3, 1), row(4, 1)]));
  await render();
  await act(async () => button(labels.reply).click());
  await act(async () => button('Submit reply').click());
  expect(container.querySelector('#comment-1 #comment-30').textContent).toContain('Just posted');
  expect(commentAPI.getComments).toHaveBeenCalledTimes(1);
});

it('copies a URL pointing to the exact comment', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  commentAPI.getComments.mockResolvedValueOnce(response([row(1)]));
  await render();
  await act(async () => button(labels.copy_link).click());
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/articles/1#comment-1`);
  delete navigator.clipboard;
});
