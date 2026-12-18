/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const { organizationAPI } = require('@/lib/api');
const { parseEuroCents, decimalEuros, summarizeFinances } = require('@/lib/utils/organizationFinances');
const OrganizationFinances = require('@/components/organization/OrganizationFinances').default;

jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key, values) => key + (values?.amount || ''),
}));
jest.mock('@/lib/api', () => ({ organizationAPI: {
  getFinances: jest.fn(), createFinanceEntry: jest.fn(), updateFinanceEntry: jest.fn(), deleteFinanceEntry: jest.fn(),
} }));

test('parses euro amounts exactly and rejects ambiguous or over-precise input', () => {
  expect(parseEuroCents('0')).toBe(0);
  expect(parseEuroCents('0,05')).toBe(5);
  expect(parseEuroCents('123.4')).toBe(12340);
  expect(decimalEuros(-5n)).toBe('-0.05');
  for (const value of ['', '1.000', '1,234.50', '-1', '1e2', '9999999999999']) {
    expect(parseEuroCents(value)).toBeNull();
  }
});

test('counts state income once and uses only the latest debt snapshot, even when the debt is paid off', () => {
  const entries = [
    { kind: 'expense', amountCents: 501 },
    { kind: 'debt', date: '2026-03-01', amountCents: 0 },
    { kind: 'debt', date: '2026-01-01', amountCents: 800000 },
  ];
  expect(summarizeFinances(entries)).toEqual({
    income: null, expense: 501n, stateFunding: null, net: null, debt: entries[1],
  });
  entries.push({ kind: 'income', amountCents: 0 });
  expect(summarizeFinances(entries).net).toBe(-501n);
  entries.push({ kind: 'stateFunding', amountCents: 500 }, { kind: 'income', amountCents: 50 });
  expect(summarizeFinances(entries)).toMatchObject({ income: 550n, stateFunding: 500n, net: 49n });
});

describe('Finances tab', () => {
  let container, root;
  const organization = { id: 7, isPublic: true };
  const button = key => [...container.querySelectorAll('button')].find(el => el.textContent === key);
  const click = async key => act(async () => button(key).click());
  const render = async (entries, canManage) => {
    organizationAPI.getFinances.mockResolvedValue({ data: { entries, canManage } });
    await act(async () => root.render(createElement(OrganizationFinances, { organization })));
  };
  const income = { id: 1, version: 0, date: '2026-03-01', kind: 'income', amountCents: 0, description: 'No revenue', published: false };
  const funding = { id: 2, date: '2025-12-01', kind: 'stateFunding', amountCents: 25011, description: 'Grant', published: true };

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => root.unmount());
    container.remove();
  });

  test('cost page shows only anonymous published totals across years', async () => {
    const original = globalThis.fetch;
    const expense = { ...funding, kind: 'expense', description: 'Hosting', amountCents: 60000 };
    const response = data => ({ ok: true, json: async () => ({ data }) });
    globalThis.fetch = jest.fn()
      .mockResolvedValueOnce(response({ organization }))
      .mockResolvedValueOnce(response({ entries: [
        income, expense, { ...expense, id: 3, date: '2026-01-01', amountCents: 2932 },
      ], canManage: true }));
    try {
      await act(async () => root.render(createElement(OrganizationFinances, { publicSlug: 'apofasi' })));
      const options = { credentials: 'omit', cache: 'no-store' };
      expect(globalThis.fetch.mock.calls).toEqual([
        ['/api/organizations/apofasi', options], ['/api/organizations/7/finances', options],
      ]);
      expect([...container.querySelectorAll('dd strong')].map(el => el.textContent))
        .toEqual(['—', '€629.32', '—', '—']);
      expect(container.textContent).toContain('missingDataHint');
      expect(container.textContent).not.toContain('Hosting');
      expect(container.textContent).not.toContain('No revenue');
      expect(container.querySelector('ul, button, select')).toBeNull();
    } finally {
      globalThis.fetch = original;
    }
  });

  test('organization visitors still see detailed records and the year filter', async () => {
    await render([funding], false);
    expect(container.querySelector('li').textContent).toContain('Grant');
    expect(container.querySelector('select').textContent).toContain('2025');
    expect(container.textContent).toContain('summaryHint');
  });

  test('records zero income privately, confirms publication and deletion, and refreshes the ledger', async () => {
    await render([], true);
    await click('add');
    const form = container.querySelector('form');
    await act(async () => {
      const select = form.querySelector('select');
      select.value = 'income';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    form.elements.amount.value = '0,00';
    form.elements.description.value = income.description;
    form.elements.date.value = income.date;
    organizationAPI.getFinances.mockResolvedValue({ data: { entries: [income], canManage: true } });
    await click('save');
    expect(organizationAPI.createFinanceEntry).toHaveBeenCalledWith(7, expect.objectContaining({
      amountCents: 0, kind: 'income', description: income.description, published: false,
    }));
    expect(container.querySelector('dd strong').textContent).toBe('€0.00');
    await click('edit');
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    container.querySelector('[name=published]').click();
    await click('save');
    expect(organizationAPI.updateFinanceEntry).not.toHaveBeenCalled();
    await click('save');
    expect(organizationAPI.updateFinanceEntry).toHaveBeenCalledWith(7, 1, expect.objectContaining({ version: 0, published: true }));
    await click('edit');
    await click('delete');
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(organizationAPI.deleteFinanceEntry).toHaveBeenCalledWith(7, 1, 0);
  });

  test('recalculates the summary when filtering years and previewing public entries', async () => {
    await render([income, funding], true);
    expect(container.textContent).toContain('includedFunding€250.11');
    await act(async () => {
      const select = container.querySelector('select');
      select.value = '2026';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.querySelector('dd strong').textContent).toBe('€0.00');
    expect(container.textContent).not.toContain('Grant');
    await act(async () => container.querySelector('input[type=checkbox]').click());
    expect(container.textContent).not.toContain('No revenue');
    expect(button('edit')).toBeUndefined();
    expect(container.querySelector('dd strong').textContent).toBe('€250.11');
  });

  test('readers have a source link and no editing controls', async () => {
    await render([{ ...funding, sourceUrl: 'https://example.org/report' }], false);
    expect(container.querySelector('a').href).toBe('https://example.org/report');
    expect(container.querySelector('button')).toBeNull();
  });
});
