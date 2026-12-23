const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { default: TransparencyPage, metadata } = require('../app/(statics)/transparency/page');

test('Transparency explains both hosting environments and links to privacy and contact', () => {
  const html = renderToStaticMarkup(React.createElement(TransparencyPage));
  expect(metadata.alternates.canonical).toMatch(/\/transparency$/);
  expect(html).toContain('href="https://cyberfolks.ro/servere-vps/"');
  expect(html).toContain('Ρουμανία');
  expect(html).toContain('προσωπικό του υπολογιστή');
  expect(html).toContain('href="/privacy"');
  expect(html).toContain('href="/contact#contact-form"');
});

test('Transparency distinguishes public visibility from storage of account-linked choices', () => {
  const html = renderToStaticMarkup(React.createElement(TransparencyPage));
  expect(html).toContain('δημόσια ψήφο');
  expect(html).toContain('αποθηκεύει την επιλογή σας μαζί με το αναγνωριστικό του λογαριασμού σας');
  expect(html).toContain('διεύθυνση IP');
  expect(html).toContain('href="#reading-section-3"');
  expect(html).toContain('id="reading-section-3"');
});
