/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Hub = require('../app/funds/BorrowerHub').default;
const { apiRequest } = require('@/lib/api/client');
const { groups } = require('../lib/borrowers.json');
const { borrowerHub } = require('../messages/el.json');

jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
jest.mock('@/lib/api/client', () => ({ apiRequest: jest.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test('never renders shared counts and only sends the chosen range and vote when joining', async () => {
  // Older API responses may contain counts during a rolling update.
  const summary = groups.map(servicer => ({
    servicer, members: 4321, votes: [9876, null, null], reports: [7643, null, null, null],
  }));
  apiRequest.mockResolvedValue({ summary });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Hub)));
    await act(async () => container.querySelectorAll('button[aria-pressed]')[1].click());
    expect(container.textContent).toContain(borrowerHub.privacy);
    expect(container.textContent).not.toMatch(/4321|9876|7643/);
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      container.querySelectorAll('input[type=number]').forEach((input, i) => {
        setValue.call(input, i ? '25000' : '100000');
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    });
    expect(container.querySelector('output').textContent).toBe('0.75');
    expect(apiRequest).toHaveBeenCalledTimes(1);
    await act(async () => container.querySelector('input[type=radio]').click());
    const select = container.querySelector('select');
    await act(async () => {
      select.value = '3';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await act(async () => container.querySelector('form button').click());
    expect(apiRequest).toHaveBeenLastCalledWith('/api/borrowers/Intrum', {
      method: 'PUT', body: JSON.stringify({ priority: 'negotiation', band: 3 }),
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test('restores a member’s own choices and clears them after leaving', async () => {
  const guestSummary = groups.map(servicer => ({ servicer, membership: null }));
  const summary = guestSummary.map(group => group.servicer === 'Cepal'
    ? { ...group, membership: { servicer: 'Cepal', priority: 'petition', band: 2 } } : group);
  apiRequest.mockReset()
    .mockResolvedValueOnce({ summary })
    .mockResolvedValueOnce({ summary: guestSummary });
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Hub)));
    expect(container.querySelector('button[aria-pressed=true]').textContent).toContain('Cepal');
    expect(container.querySelectorAll('input[type=radio]')[2].checked).toBe(true);
    expect(container.querySelector('select').value).toBe('2');
    const leave = Array.from(container.querySelectorAll('button'))
      .find(button => button.textContent === borrowerHub.leave);
    await act(async () => leave.click());
    expect(apiRequest).toHaveBeenLastCalledWith('/api/borrowers/Cepal', { method: 'DELETE' });
    expect(container.querySelectorAll('input[type=radio]')[2].checked).toBe(false);
    expect(container.querySelector('select').value).toBe('');
    expect(container.querySelector('[role=status]').textContent).toBe(borrowerHub.left);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    confirm.mockRestore();
  }
});
