/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement, HTMLTextAreaElement, navigator */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { renderToStaticMarkup } = require('react-dom/server');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/link', () => {
  return function MockLink({ href, children, className, id }) {
    return React.createElement('a', { href, className, id }, children);
  };
});

const PlatformPage = require('../app/(statics)/platform/page').default;
const DemocracyPage = require('../app/(statics)/amesi-dimokratia/page').default;
const FeaturesPage = require('../app/(statics)/platform/features/page').default;
const RolesPage = require('../app/(statics)/platform/roles/page').default;

describe('/platform links', () => {
  test('the democracy guide leads to the invitation and existing participation tools', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(React.createElement(DemocracyPage));
    expect(page.querySelector('h1').textContent).toBe('Παρατηρητήριο Άμεσης Δημοκρατίας');
    const world = page.querySelector('#world');
    expect(world.querySelectorAll('article')).toHaveLength(3);
    for (const value of ['58,3%', '73,06%', '89,03%', '7,46%']) {
      expect(world.textContent).toContain(value);
    }
    const cases = page.querySelector('#referendum').closest('section');
    expect(cases.querySelector('a[href^="https://www.ethnos.gr/"]')).toBeTruthy();
    expect(cases.querySelector('a[href^="https://www.ypes.gr/"]').closest('article').textContent).toContain('61,31%');
    expect(page.querySelector('#institutions').closest('section').querySelector('a[href^="https://www.hellenicparliament.gr/"]')).toBeTruthy();
    expect(page.querySelector('#participate')).toBeTruthy();
    for (const href of ['#participate', '/contact#contact-form', '/suggestions/new', '/polls', '/dream-team/gr']) {
      expect(page.querySelector(`a[href="${href}"]`)).toBeTruthy();
    }
  });

  test('explains each choice and copies the local draft only on request', async () => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      act(() => root.render(React.createElement(DemocracyPage)));
      const choices = container.querySelectorAll('fieldset button');
      act(() => choices[1].click());
      expect(container.querySelector('fieldset [role=status]').textContent).toContain('κοινοβούλιο');
      act(() => choices[0].click());
      expect(container.querySelector('fieldset [role=status]').textContent).toContain('Σωστά');
      expect(choices[1].getAttribute('aria-pressed')).toBe('false');
      const copy = container.querySelector('#proposal button');
      expect(copy.disabled).toBe(true);
      const input = container.querySelector('#proposal textarea');
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Νέο πάρκο');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(writeText).not.toHaveBeenCalled();
      await act(async () => copy.click());
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Νέο πάρκο'));
      writeText.mockRejectedValueOnce(new Error('Clipboard unavailable'));
      await act(async () => copy.click());
      expect(container.querySelector('#proposal [role=status]').textContent).toContain('χειροκίνητα');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else delete navigator.clipboard;
      act(() => root.unmount());
      container.remove();
    }
  });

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
      '/platform/objects', '/map', '/invitations', '/contribute', '/become-moderator', '/reporters', '/about', '/mission',
      '/amesi-dimokratia', '/transparency', '/platform/responsibilities', '/platform/security', '/platform/cost',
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

describe('/platform/features', () => {
  test('links to current tools and keeps the original eight section targets', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(React.createElement(FeaturesPage));
    expect(Array.from(page.querySelectorAll('header a'), a => a.getAttribute('href')))
      .toEqual(['/platform', '/suggestions/new', '/map']);
    const targets = Array.from({ length: 8 }, (_, i) => {
      const target = page.querySelector('#reading-section-' + (i + 1));
      return (target.closest('a') || target.querySelector('a')).getAttribute('href');
    });
    expect(targets).toEqual([
      '/news', '/polls', '/locations', '/worthy-citizens', '/videos', '/bookmarks',
      '/platform/roles', '/platform/security',
    ]);
    expect(page.textContent).not.toContain('items.');
  });

  test('the desktop and mobile controls share a filter and can show all features again', () => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    try {
      act(() => root.render(React.createElement(FeaturesPage)));
      const links = () => Array.from(container.querySelectorAll('section a'), a => a.getAttribute('href'));
      const all = links();
      const select = container.querySelector('select');
      const button = label => Array.from(container.querySelectorAll('button')).find(b => b.textContent === label);
      const politics = ['/dream-team', '/elections/political-parties', '/positions'];
      expect(all.slice(0, 3)).toEqual(politics);
      act(() => button('Πολιτική').click());
      expect(select.value).toBe('politics');
      expect(links()).toEqual(politics);
      for (const href of politics) {
        const steps = container.querySelectorAll(`a[href="${href}"] ol li`);
        expect(steps).toHaveLength(3);
        for (const step of steps) expect(step.textContent.trim()).not.toBe('');
      }
      act(() => button('Συμμετοχή').click());
      expect(select.value).toBe('participation');
      expect(links()).toEqual(['/suggestions', '/polls', '/progress', '/civic-questions']);
      act(() => {
        select.value = 'personal';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(button('Ο λογαριασμός μου').getAttribute('aria-pressed')).toBe('true');
      expect(links()).toEqual(['/following', '/bookmarks', '/my-votes']);
      act(() => button('Όλες').click());
      expect(links()).toEqual(all);
    } finally {
      act(() => root.unmount());
      container.remove();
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
