/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, navigator */

const { act } = require('react');
const { createRoot } = require('react-dom/client');
const Guide = require('../app/(statics)/contribute/ai/Guide').default;

jest.mock('next-intl', () => ({
  useLocale: () => 'el',
  useTranslations: () => key => key,
}));
jest.mock('@/components/ui/ShareModal', () => () => null);

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test.each(['el', 'en', 'ro'])('publishing prompts copy their own previews independently of local review prompts (%s)', async locale => {
  const text = require(`../app/(statics)/contribute/ai/${locale}.json`);
  const container = document.createElement('div');
  const root = createRoot(container);
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    await act(async () => root.render(<Guide text={text} initialPlace="Kalamata" title="AI" />));
    const news = container.querySelector('#daily-news');
    expect(news.textContent).toContain(text.dailyNotice);
    await act(async () => news.querySelector('button').click());
    const prompt = writeText.mock.calls[0][0];
    expect(prompt).toBe(news.querySelector('details p').textContent);
    expect(prompt).toContain('https://appofasi.gr/my-news');
    expect(prompt).not.toContain('Kalamata');
    expect(prompt).not.toContain(text.rules);
    const parliament = container.querySelector('#parliament-update');
    expect(parliament.textContent).toContain(text.parliamentNotice);
    await act(async () => parliament.querySelector('button').click());
    const update = writeText.mock.calls[1][0];
    expect(update).toBe(parliament.querySelector('details p').textContent);
    expect(update).toContain('https://www.hellenicparliament.gr/');
    expect(update).toContain('https://appofasi.gr/civic-questions/create');
    expect(update).not.toContain('Kalamata');
    expect(update).not.toContain(text.rules);
    expect(update).not.toContain(text.dailyTask);
    expect(container.querySelector('section').textContent).toContain(text.rules);
  } finally {
    await act(async () => root.unmount());
    delete navigator.clipboard;
  }
});
