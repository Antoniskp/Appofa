/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */

const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const Guide = require('../app/(statics)/contribute/ai/Guide').default;

jest.mock('next-intl', () => ({
  useLocale: () => 'el',
  useTranslations: () => key => key,
}));
jest.mock('@/components/ui/ShareModal', () => () => null);

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test.each(['el', 'en', 'ro'])('moderator guide links to tools and scopes each review prompt (%s)', async locale => {
  const text = require(`../app/(statics)/contribute/ai/${locale}.json`);
  const container = document.createElement('div');
  const root = createRoot(container);
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    await act(async () => root.render(createElement(Guide, { text, initialPlace: 'Kalamata', title: 'AI' })));
    expect([...container.querySelectorAll('section ol:first-of-type a')].map(a => a.getAttribute('href')))
      .toEqual(['/register', '/profile', '/become-moderator', '/moderator']);
    const links = container.querySelectorAll('section:first-of-type details.group > div > a');
    expect([...links].map(a => a.getAttribute('href'))).toEqual([
      '/admin/persons', '/civic-questions', '/civic-questions', '/editor', '/polls',
      '/suggestions', '/candidates', '/locations', 'https://github.com/Antoniskp/Appofasistis',
      'https://github.com/Antoniskp/Appofa',
    ]);
    for (const link of links) {
      const row = link.closest('details');
      expect(link.textContent.trim()).not.toBe('→');
      await act(async () => row.querySelector('button').click());
      const prompt = writeText.mock.calls.at(-1)[0];
      expect(prompt).toBe(row.querySelector('details > p').textContent);
      expect(prompt).toContain(text.workRules);
      expect(prompt).toContain(text.rules);
      const local = ['council', 'issues', 'representatives', 'location']
        .some(key => row.querySelector('summary').textContent === text.work[key][0]);
      expect(prompt.includes('Kalamata')).toBe(local);
    }
  } finally {
    await act(async () => root.unmount());
    delete navigator.clipboard;
  }
});

test.each(['el', 'en', 'ro'])('publishing prompts copy their own previews independently of local review prompts (%s)', async locale => {
  const text = require(`../app/(statics)/contribute/ai/${locale}.json`);
  const container = document.createElement('div');
  const root = createRoot(container);
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    await act(async () => root.render(createElement(Guide, { text, initialPlace: 'Kalamata', title: 'AI' })));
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
