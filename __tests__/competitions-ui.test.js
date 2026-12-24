/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { apiRequest } = require('@/lib/api/client');
const Competition = require('../components/competitions/Competition').default;
const Widget = require('../components/home/PersonOfDay').default;

jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 8, role: 'admin' } }) }));
jest.mock('@/lib/api/client', () => ({ apiRequest: jest.fn() }));
jest.mock('@/components/user/UserAvatar', () => () => null);
jest.mock('next/link', () => ({ href, children }) => require('react').createElement('a', { href }, children));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const person = { id: 9, firstNameNative: 'Alex', slug: 'alex' };
let root, container;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  apiRequest.mockReset().mockImplementation(async path => path.includes('search?')
    ? { people: [person] }
    : { round: '2026-12', pick: person, leaders: [] });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test('daily pick links to profile and competition', async () => {
  await act(async () => root.render(React.createElement(Widget)));
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/day/pick');
  expect(container.querySelector('a[href="/persons/alex"]').textContent).toContain('Alex');
  expect(container.querySelector('a[href="/competitions"]')).toBeTruthy();
});

test('daily user pick shows the handle and links to the user account', async () => {
  apiRequest.mockResolvedValueOnce({ pick: { username: 'riverbank', firstNameNative: 'Alex' } });
  await act(async () => root.render(React.createElement(Widget)));
  expect(container.querySelector('a[href="/users/riverbank"]').textContent).toContain('@riverbank');
});

test.each([true, false])('users are selectable before typing, admin mode %s', async admin => {
  apiRequest.mockImplementation(async path => path.includes('search?')
    ? { people: [{ id: 21, username: 'riverbank' }] }
    : { round: '2026-12-24', pick: null, leaders: [] });
  await act(async () => root.render(React.createElement(Competition, { admin })));
  await act(async () => new Promise(resolve => setTimeout(resolve, 10)));
  const link = container.querySelector('a[href="/users/riverbank"]');
  expect(link.textContent).toBe('@riverbank');
  await act(async () => link.parentElement.querySelector('button').click());
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/day/' + (admin ? 'pick' : 'vote'),
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ personId: 21, round: '2026-12-24' }) }));
});

test.each([true, false])('monthly choice uses the corresponding endpoint, admin mode %s', async admin => {
  await act(async () => root.render(React.createElement(Competition, { admin })));
  await act(async () => container.querySelectorAll('button[aria-pressed]')[1].click());
  const input = container.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Al');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
  await act(async () => container.querySelector('section button').click());
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/month/' + (admin ? 'pick' : 'vote'),
    expect.objectContaining({ method: admin ? 'DELETE' : 'PUT' }));
});
