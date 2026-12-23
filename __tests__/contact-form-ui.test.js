/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement, HTMLTextAreaElement */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const ContactForm = require('../components/ContactForm').default;
const { messageAPI } = require('../lib/api');
const copy = require('../messages/el.json').static_pages.write;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../lib/api', () => ({ messageAPI: { create: jest.fn() } }));
jest.mock('../lib/auth-context', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../components/ui/LocationSelector', () => () => null);

test('guests can customize a suggested subject and retry without losing their message', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(ContactForm)));
  const form = container.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const fill = (name, value) => {
    const prototype = name === 'message' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field(name), value);
    field(name).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = () => act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  act(() => {
    fill('name', 'Alex');
    fill('email', 'alex@example.org');
    fill('message', 'I can check local election data.');
  });
  for (const subject of [copy.party, copy.issue, copy.help]) {
    act(() => [...form.querySelectorAll('button')].find(b => b.textContent === subject).click());
    expect(field('subject').value).toBe(subject);
  }
  expect(messageAPI.create).not.toHaveBeenCalled();
  act(() => fill('subject', 'Local data'));
  messageAPI.create.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true });
  await submit();
  expect(form.querySelector('[role="alert"]').textContent).toContain(copy.error);
  expect(field('message').value).toBe('I can check local election data.');
  await submit();
  expect(messageAPI.create).toHaveBeenLastCalledWith(expect.objectContaining({
    type: 'contact', subject: 'Local data', email: 'alex@example.org', name: 'Alex',
  }));
  expect(form.querySelector('[role="status"]').textContent).toContain(copy.sent);
  expect(field('message').value).toBe('');
  act(() => root.unmount());
});
