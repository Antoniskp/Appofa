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

async function change(control, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set.call(control, value);
    control.dispatchEvent(new window.Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}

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
    const cards = [...container.querySelectorAll('#sales article')];
    const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
    for (const [year, millions] of [['2017', 45], ['2018', 66], ['2020-12-18', 42], ['2022', 130]]) {
      expect(cards.find(card => card.querySelector('time').dateTime.startsWith(year)).textContent).toContain(euro.format(millions * 1e6));
    }
    const input = container.querySelector('input[type=search]');
    await change(input, 'GALAXY');
    expect(container.querySelectorAll('#sales article')).toHaveLength(1);
    expect(container.querySelector('#sales article').textContent).not.toContain(euro.format(5508e6));
    await change(input, 'πειραιως phoenix');
    expect(container.querySelector('#sales article').textContent).toContain('Intrum Hellas');
    expect(container.querySelector('#sales article').textContent).not.toContain(euro.format(576e6));
    await change(input, '');
    await change(container.querySelector('#sales select'), 'doValue Greece');
    expect(container.querySelectorAll('#sales article')).toHaveLength(3);
    expect(container.querySelector('#sales').textContent).not.toContain('Cairo');
    for (const row of container.querySelectorAll('#sales article')) {
      expect(row.textContent).toContain('Frontier');
      expect(row.querySelectorAll('a')).toHaveLength(2);
    }

    const filters = container.querySelectorAll('#sales select');
    await change(filters[2], '2024');
    expect(container.querySelectorAll('#sales article')).toHaveLength(1);
    await change(filters[3], 'consumer');
    expect(container.querySelectorAll('#sales article')).toHaveLength(0);
    await act(async () => container.querySelector('#sales button').click());
    expect(container.querySelectorAll('#sales article')).toHaveLength(cards.length);
    const template = container.querySelector('#letters select');
    for (const key of ['statement', 'complaint', 'proposal', 'request']) {
      await change(template, key);
      const file = container.querySelector('#letters a[download]');
      expect(file.download).toBe('appofasi-' + key + '.txt');
      expect(decodeURIComponent(file.href)).toContain(container.querySelector('textarea').value);
    }
    const court = container.querySelector('#court');
    const search = court.querySelector('input');
    const select = court.querySelector('select');
    const results = () => court.querySelectorAll('article:not([id])');
    expect(results()).toHaveLength(6);
    await change(search, 'C‑415/11');
    expect(results()).toHaveLength(1);
    expect(results()[0].querySelector('a').href).toContain('/' + locale.toUpperCase() + '/TXT/?uri=CELEX%3A62011CJ0415');
    await change(select, select.options[1].value);
    expect(results()).toHaveLength(0);
    expect(court.querySelectorAll('article[id]')).toHaveLength(dates.length);
    await act(async () => court.querySelector('button').click());
    expect(results()).toHaveLength(6);
    await change(search, '3869/2010');
    expect(results()).toHaveLength(1);
    expect(results()[0].textContent).toContain('6/2026');
    expect(container.querySelector('textarea').value).toContain('δικαιούχο');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
