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

test('compares end-of-month payments with and without interest, including the deposit once', () => {
  const { quote } = require('../app/funds/Compare');
  const plan = { principal: '12000', deposit: '2000', rate: '5', months: '24' };
  const result = quote(plan);
  expect(result.total).toBeCloseTo(12529.13, 2);
  expect(result.monthly).toBeCloseTo(438.71, 2);
  expect(quote({ ...plan, rate: '0', months: '10' })).toEqual({ monthly: 1000, interest: 0, total: 12000 });
  for (const invalid of [{ months: '1.5' }, { months: '0' }, { deposit: '13000' }, { rate: '-1' }]) {
    expect(quote({ ...plan, ...invalid })).toBeNull();
  }
});

test('returns to the selected servicer and requires a separate opt-in for annual summaries', async () => {
  const summary = groups.map(servicer => ({ servicer }));
  apiRequest.mockReset().mockResolvedValue({ summary });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  window.location.hash = '#groups-QQuant';
  try {
    await act(async () => root.render(React.createElement(Hub)));
    expect(container.querySelector('button[aria-pressed=true]').textContent).toBe('QQuant');
    const select = container.querySelector('form select');
    await act(async () => {
      select.value = '2';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    const checkbox = container.querySelector('form input[type=checkbox]');
    expect(checkbox.checked).toBe(false);
    await act(async () => checkbox.click());
    expect(container.querySelector('form').checkValidity()).toBe(false);
    await act(async () => {
      container.querySelectorAll('form select[required]').forEach((field, i) => {
        field.value = i === 3 ? '2020' : '0';
        field.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
    });
    await act(async () => container.querySelector('form button').click());
    expect(apiRequest).toHaveBeenLastCalledWith('/api/borrowers/QQuant', {
      method: 'PUT', body: JSON.stringify({ priority: null, band: 2,
        publication: { consent: true, loan: 0, debt: 0, term: 0, year: 2020 } }),
    });
  } finally {
    window.location.hash = '';
    await act(async () => root.unmount());
    container.remove();
  }
});
