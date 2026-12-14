/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { renderToStaticMarkup } = require('react-dom/server');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/link', () => {
  return function MockLink({ href, children, className }) {
    return React.createElement('a', { href, className }, children);
  };
});

const PlatformPage = require('../app/(statics)/platform/page').default;
const RolesPage = require('../app/(statics)/platform/roles/page').default;

describe('/platform links', () => {
  test('keeps the original directory, adds the voting guide and puts help first', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(React.createElement(PlatformPage));
    const links = selector => Array.from(page.querySelectorAll(selector), a => a.getAttribute('href'));
    expect(links('header a')).toEqual(['/polls', '/suggestions/new', '/locations']);
    expect(links('nav ol:first-of-type a').slice(0, 5)).toEqual([
      '/news', '/suggestions/new', '/suggestions', '/polls', '/following',
    ]);
    expect(links('#start a')).toEqual(['/instructions', '/platform/install-app', '/faq']);
    expect(links('section a').sort()).toEqual([
      '/instructions', '/platform/install-app', '/faq', '/platform/participation', '/suggestions',
      '/platform/badges', '/platform/features', '/platform/modules', '/platform/flows', '/platform/roles',
      '/platform/objects', '/map', '/contribute', '/become-moderator', '/reporters', '/about', '/mission',
      '/transparency', '/platform/responsibilities', '/platform/security', '/platform/cost',
      '/platform/technology', '/github-files', '/platform/production-rules', '/rules', '/privacy',
      '/terms', '/contact',
    ].sort());
    expect(page.textContent).toContain('Τεχνολογίες');
    expect(page.textContent).not.toContain('pages.');
  });

  test('documents article creation and ownership for all four account roles', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(React.createElement(RolesPage));
    for (const label of ['Δημιουργία άρθρου', 'Επεξεργασία και διαγραφή δικών μου άρθρων']) {
      const row = Array.from(page.querySelectorAll('tbody tr')).find(tr => tr.cells[0].textContent === label);
      expect(Array.from(row.cells).slice(1).map(td => td.textContent)).toEqual(Array(4).fill('✅'));
    }
  });
});

describe('/platform directory', () => {
  let root;
  let input;
  beforeEach(() => {
    const container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    act(() => root.render(React.createElement(PlatformPage)));
    input = container.querySelector('input[type="search"]');
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
  });

  function search(text) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  test('allows mobile sections to expand and collapse', () => {
    const toggle = document.querySelector('#participate button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  test('brings results into view when searching from low on the page', () => {
    const directory = document.getElementById('start').parentElement.parentElement;
    directory.getBoundingClientRect = () => ({ top: -600 });
    directory.scrollIntoView = jest.fn();
    search('github');
    expect(directory.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    expect(document.querySelector('section a').getAttribute('href')).toBe('/github-files');
  });

  test('matches unaccented words across the heading and description, reveals results and resets', () => {
    search('ΣΥΜΜΕΤΟΧΗ  ονοματος');
    expect(document.querySelectorAll('section a')).toHaveLength(1);
    expect(document.querySelector('section a').getAttribute('href')).toBe('/platform/participation');
    expect(document.querySelector('#participate-pages').classList.contains('hidden')).toBe(false);
    search('no-such-guide');
    expect(document.querySelectorAll('section')).toHaveLength(0);
    act(() => document.querySelector('button[aria-label="Καθαρισμός αναζήτησης"]').click());
    expect(document.activeElement).toBe(input);
    expect(document.querySelectorAll('section')).toHaveLength(7);
  });
});
