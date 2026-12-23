const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { default: AboutPage, generateMetadata } = require('../app/(statics)/about/page');
const { Contributors } = require('../app/(statics)/about/Contributors');
const { SITE_URL } = require('../lib/seo');

jest.mock('next-intl/server', () => ({
  getTranslations: async () => require('next-intl').useTranslations(),
}));

const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false });
});
afterEach(() => { global.fetch = originalFetch; });

test('About links the creator, public participation and transparency while keeping old bookmarks', async () => {
  const html = renderToStaticMarkup(React.createElement(AboutPage));
  expect(html).toContain('Αντώνιος Παναγιωτόπουλος');
  expect(html).toContain(require('../messages/el.json').aboutPage.personalInvite);
  expect(html).toContain('href="/contact#contact-form"');
  expect(html).toContain('href="/organizations/apofasi?tab=tab_finances"');
  for (const href of ['/users/Antonis', '/platform', '/locations', '/news', '/polls', '/suggestions',
    '/mission', '/transparency', '/rules', '/contribute', '/contact', 'https://github.com/Antoniskp/Appofa/graphs/contributors']) {
    expect(html).toContain(`href="${href}"`);
  }
  for (let n = 1; n <= 9; n++) expect(html).toContain(`id="reading-section-${n}"`);
  const metadata = await generateMetadata();
  expect(metadata.alternates.canonical).toBe(`${SITE_URL}/about`);
  expect(metadata.description).toBe(require('../messages/el.json').aboutPage.description);
});

test('GitHub credits refresh from public user accounts and skip automation', async () => {
  global.fetch.mockResolvedValue({ ok: true, json: async () => [
    { type: 'Bot', login: 'Copilot', id: 2 },
    { type: 'User', login: 'new-contributor', id: 3 },
  ] });
  const html = renderToStaticMarkup(await Contributors());
  expect(html).toContain('href="https://github.com/new-contributor"');
  expect(html).not.toContain('Copilot');
  expect(global.fetch.mock.calls[0][0].href).toBe('https://api.github.com/repos/Antoniskp/Appofa/contributors?per_page=100');
});

test('verified contributors still appear when GitHub is unavailable', async () => {
  global.fetch.mockRejectedValue(new Error('offline'));
  const html = renderToStaticMarkup(await Contributors());
  expect(html).toContain('href="https://github.com/Antoniskp"');
  expect(html).toContain('href="https://github.com/MakisMpak"');
});
