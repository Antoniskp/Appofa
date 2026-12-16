/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window, HTMLTextAreaElement */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('@/components/ProtectedRoute', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('@/components/admin/AdminLayout', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('@/lib/api/admin', () => ({ adminAPI: { outreachList: jest.fn(), outreachSave: jest.fn() } }));
const { adminAPI } = require('@/lib/api/admin');
const Page = require('@/app/admin/outreach/page').default;
const { default: Import, newsletterContent } = require('@/components/admin/OutreachImport');
let root, container;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  jest.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});
const click = text => act(async () => [...container.querySelectorAll('button')].find(b => b.textContent.includes(text)).click());

test('party draft opens a mail client only after approval and edits invalidate approval', async () => {
  adminAPI.outreachList.mockResolvedValue({ data: [{ id: 1, kind: 'contact', category: 'party', email: 'party@example.org', name: 'Test Party', subject: null, body: null }] });
  adminAPI.outreachSave.mockImplementation(async record => ({ data: { ...record, id: 2 } }));
  await act(async () => root.render(React.createElement(Page)));
  await click('Test Party');
  await click('Νέο προσχέδιο');
  expect(container.querySelector('textarea').value).toContain('κόμματός σας');
  expect(container.querySelector('a[href^="mailto"]')).toBeNull();
  await click('Έγκριση');
  expect(adminAPI.outreachSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'ready', contactId: 1 }));
  expect(decodeURIComponent(container.querySelector('a[href^="mailto"]').href)).toContain('Test Party');
  await act(async () => {
    const body = container.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(body, 'Edited');
    body.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(container.querySelector('a[href^="mailto"]')).toBeNull();
});

test('import transfers only message content and escapes plain text for newsletters', async () => {
  const onApply = jest.fn();
  adminAPI.outreachList.mockResolvedValue({ data: [{ kind: 'template', name: 'Sample', subject: '{{name}}', body: '<script>\n&', language: 'en', email: 'unused@example.org' }] });
  await act(async () => root.render(React.createElement(Import, { onApply })));
  await click('Εισαγωγή');
  await act(async () => {
    const select = container.querySelector('select');
    select.value = '0';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(onApply).toHaveBeenCalledWith({ subject: 'Community', body: '<script>\n&', language: 'en' });
  expect(newsletterContent(onApply.mock.calls[0][0]).htmlContent).toBe('&lt;script&gt;<br>&amp;');
});
