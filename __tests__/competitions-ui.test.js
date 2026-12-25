/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { apiRequest } = require('@/lib/api/client');
const Competition = require('../components/competitions/Competition').default;
const Widget = require('../components/home/PersonOfDay').default;

const { useAuth } = require('@/lib/auth-context');
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api/client', () => ({ apiRequest: jest.fn() }));
jest.mock('@/components/user/UserAvatar', () => () => null);
jest.mock('next/link', () => ({ href, children }) => require('react').createElement('a', { href }, children));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const person = { id: 9, firstNameNative: 'Alex', slug: 'alex' };
let root, container;
beforeEach(() => {
  useAuth.mockReturnValue({ user: { id: 8, role: 'admin' } });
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
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/highlights');
  expect(container.querySelector('a[href="/persons/alex"]').textContent).toContain('Alex');
  expect(container.querySelector('a[href="/competitions"]')).toBeTruthy();
  expect(container.textContent).toContain('Δεν υπάρχουν ακόμη ψήφοι');
});

test('homepage shows one leader per category and links each round', async () => {
  const leaders = {
    day: { person, votes: 7 },
    month: { person: { id: 12, username: 'monthly' }, votes: 14, tied: true },
    year: { person: { id: 13, username: 'annual' }, votes: 51 },
  };
  apiRequest.mockResolvedValueOnce({ pick: null, leaders });
  await act(async () => root.render(React.createElement(Widget)));
  const entries = container.querySelectorAll('li');
  expect(entries).toHaveLength(3);
  ['day', 'month', 'year'].forEach((category, i) => {
    expect(entries[i].querySelector('a').getAttribute('href')).toBe('/competitions?category=' + category);
    expect(entries[i].textContent).toContain(['Alex', '@monthly', '@annual'][i]);
  });
  expect(entries[1].textContent).toContain('Ισοβαθμία');
});

test('a yearly homepage link opens the yearly standings', async () => {
  const Page = require('../app/competitions/page').default;
  const page = await Page({ searchParams: Promise.resolve({ category: 'year' }) });
  await act(async () => root.render(page));
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/year');
});

test('daily user pick shows the handle and links to the user account', async () => {
  apiRequest.mockResolvedValueOnce({ leaders: {}, pick: { username: 'riverbank', firstNameNative: 'Alex' } });
  await act(async () => root.render(React.createElement(Widget)));
  expect(container.querySelector('a[href="/users/riverbank"]').textContent).toContain('@riverbank');
});

test.each([Widget, Competition])('%p clears member-only results immediately on logout', async Component => {
  const pick = { id: 21, username: 'riverbank' };
  apiRequest.mockResolvedValueOnce(Component === Widget ? { leaders: { month: { person: pick, votes: 1 } } } : { round: '2026-12-24', pick, leaders: [{ person: pick, votes: 1 }] });
  await act(async () => root.render(React.createElement(Component)));
  expect(container.textContent).toContain('@riverbank');
  useAuth.mockReturnValue({ user: null });
  apiRequest.mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => root.render(React.createElement(Component)));
  expect(container.textContent).not.toContain('@riverbank');
  expect(apiRequest).toHaveBeenCalledTimes(2);
});

test.each([true, false])('users and people appear only after searching, admin mode %s', async admin => {
  apiRequest.mockImplementation(async path => path.includes('search?')
    ? { people: [{ id: 21, username: 'riverbank', firstNameNative: 'Alex' }, person] }
    : { round: '2026-12-24', pick: null, leaders: [] });
  await act(async () => root.render(React.createElement(Competition, { admin })));
  const input = container.querySelector('input');
  const type = async value => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
  };
  await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
  await type('A');
  expect(apiRequest.mock.calls.some(([path]) => path.includes('search?'))).toBe(false);
  await type('Al');
  expect(container.querySelector('a[href="/persons/alex"]')).toBeTruthy();
  const link = container.querySelector('a[href="/users/riverbank"]');
  expect(link.textContent).toContain('@riverbank');
  await act(async () => link.parentElement.querySelector('button').click());
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/day/' + (admin ? 'pick' : 'vote'),
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ personId: 21, round: '2026-12-24' }) }));
  expect(input.value).toBe('');
  expect(container.querySelector('a[href="/users/riverbank"]')).toBeNull();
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

test('vote from the ranking, show movement and focus search when changing vote', async () => {
  const other = { id: 12, username: 'other' };
  const data = { round: '2026-12-24', totalVotes: 10, totalCandidates: 3,
    leaders: [{ person, votes: 4 }, { person: other, votes: 3 }] };
  apiRequest.mockResolvedValueOnce(data).mockResolvedValueOnce({ success: true })
    .mockResolvedValueOnce({ ...data, vote: other, leaders: [{ person, votes: 4 }, { person: other, votes: 4 }] });
  await act(async () => root.render(React.createElement(Competition)));
  expect(container.querySelector('ol').textContent).toContain('30%');
  await act(async () => container.querySelectorAll('ol button')[1].click());
  expect(apiRequest).toHaveBeenCalledWith('/api/competitions/day/vote', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ personId: other.id, round: data.round }),
  }));
  expect(container.querySelectorAll('ol button')[1].disabled).toBe(true);
  expect(container.textContent).toContain('Ισοβαθμία');
  expect(container.textContent).toContain('↑1');
  await act(async () => container.querySelector('section button').click());
  expect(document.activeElement).toBe(container.querySelector('input'));
});

test('missing profiles can be sent privately for review without casting a vote', async () => {
  apiRequest.mockResolvedValueOnce({ round: '2026-12-24', leaders: [] }).mockResolvedValueOnce({ people: [] });
  await act(async () => root.render(React.createElement(Competition)));
  const input = container.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Someone');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
  await act(async () => container.querySelector('form button').click());
  const [path, options] = apiRequest.mock.calls.at(-1);
  expect(path).toBe('/api/feedback');
  expect(JSON.parse(options.body)).toMatchObject({ isPrivate: true, sourcePath: '/competitions', title: expect.stringContaining('Someone') });
});
