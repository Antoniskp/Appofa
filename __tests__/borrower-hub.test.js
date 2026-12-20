/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Hub = require('../app/funds/BorrowerHub').default;
const { apiRequest } = require('@/lib/api/client');
const { groups } = require('../lib/borrowers.json');

jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
jest.mock('@/lib/api/client', () => ({ apiRequest: jest.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test('only the selected range and vote leave the page when joining a group', async () => {
  const summary = groups.map(servicer => ({ servicer, votes: [], reports: [] }));
  apiRequest.mockResolvedValue({ summary });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Hub)));
    await act(async () => container.querySelectorAll('button[aria-pressed]')[1].click());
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
