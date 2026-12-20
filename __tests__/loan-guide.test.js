/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const dates = require('../lib/borrowers/dates.json');
const Guide = require('../app/funds/LoanGuide').default;
let mockLocale = 'el';
jest.mock('next-intl/server', () => ({ getLocale: async () => mockLocale }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test.each(['en', 'ro', 'el'])('loan guide links every event to evidence and separates price bases in %s', async locale => {
  mockLocale = locale;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(await Guide()));
    for (const { source, date, titles } of dates) {
      const row = container.querySelector('#' + source + '-' + date);
      expect(row.textContent).toContain(titles[locale]);
      expect(row.querySelector('a').href).toMatch(/^https:/);
    }
    const cards = container.querySelectorAll('#sales article');
    const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
    for (const [index, millions] of [[0, 45], [1, 66], [3, 42], [5, 130]]) {
      expect(cards[index].textContent).toContain(euro.format(millions * 1e6));
    }
    const input = container.querySelector('input[type=search]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'GALAXY');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(container.querySelectorAll('#sales article')).toHaveLength(1);
    expect(container.querySelector('#sales article').textContent).not.toContain(euro.format(5508e6));
    expect(container.querySelector('textarea').value).toContain('δικαιούχο');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
