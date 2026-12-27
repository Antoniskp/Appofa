/** @jest-environment <rootDir>/jest-jsdom-env.js */

const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const { locationElectionAPI } = require('@/lib/api');
const LocationElectionsTab = require('@/components/locations/LocationElectionsTab').default;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('@/lib/api', () => ({
  locationElectionAPI: { getElections: jest.fn(), castVote: jest.fn(), removeVote: jest.fn() },
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));

const candidate = { userId: 7, username: 'Alex', votes: 1, percentage: 100 };
const roles = [
  { roleKey: 'moderator', roleTitle: 'Συντονιστής', totalVotes: 0, results: [{ ...candidate, votes: 0 }] },
  { roleKey: 'mayor', roleTitle: 'Δήμαρχος', totalVotes: 1, currentHolder: { username: 'Maria' },
    myVote: { candidateUserId: 7 }, results: [candidate] },
];

let root;
let container;

async function renderTab(canVote) {
  locationElectionAPI.getElections.mockResolvedValue({ success: true, canVote, elections: roles });
  container = globalThis.document.createElement('div');
  globalThis.document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(LocationElectionsTab, { locationId: 5, isAuthenticated: canVote })));
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test('shows progress, opens one search at a time and submits the selected role', async () => {
  await renderTab(true);
  expect(container.textContent).toContain('1 από 2 θέσεις');
  expect(container.textContent).toContain('Maria');
  expect(container.querySelector('input')).toBeNull();
  const [pending, voted] = container.querySelectorAll('article');
  act(() => voted.querySelector('button').click());
  expect(voted.querySelector('input')).toBeTruthy();
  act(() => pending.querySelector('button').click());
  expect(voted.querySelector('input')).toBeNull();
  const input = pending.querySelector('input');
  act(() => {
    Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value').set.call(input, '@alex');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  locationElectionAPI.castVote.mockResolvedValue({ success: true });
  locationElectionAPI.getElections.mockResolvedValueOnce({
    success: true, canVote: true, elections: [{ ...roles[0], myVote: { candidateUserId: 7 } }, roles[1]],
  });
  await act(async () => pending.querySelectorAll('button')[1].click());
  expect(locationElectionAPI.castVote).toHaveBeenCalledWith(5, 'moderator', 7);
  expect(container.querySelector('input')).toBeNull();
  expect(container.textContent).toContain('2 από 2 θέσεις');
  locationElectionAPI.removeVote.mockResolvedValue({ success: true });
  await act(async () => pending.querySelectorAll('button')[1].click());
  expect(locationElectionAPI.removeVote).toHaveBeenCalledWith(5, 'moderator');
  expect(container.textContent).toContain('1 από 2 θέσεις');
});

test('guests can expand results without personal controls', async () => {
  await renderTab(false);
  expect(container.querySelector('button, input, [role="status"]')).toBeNull();
  expect(container.querySelectorAll('details')).toHaveLength(1);
  container.querySelector('summary').click();
  expect(container.querySelector('details').open).toBe(true);
  expect(container.querySelector('li').textContent).toContain('1 ψήφος · 100%');
});
