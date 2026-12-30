/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const {
  InitiativeFields, InitiativeReader, newDraft, canConvert, lawPath, parseLawLink, draftPayload,
} = require('../components/suggestions/Initiative');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('@/components/ui/LoginLink', () => ({ children }) => children);

describe('Legislative initiative form and reader', () => {
  let host, root;
  beforeEach(() => {
    host = globalThis.document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  it('only offers conversion for public citizen posts open to all signed-in users', () => {
    const post = { type: 'idea', visibility: 'public', voteRestriction: 'authenticated' };
    expect(canConvert(post)).toBe(true);
    for (const change of [{ organizationId: 1 }, { visibility: 'private' }, { voteRestriction: 'locals_only' }, { type: 'legislative_initiative' }]) {
      expect(canConvert({ ...post, ...change })).toBe(false);
    }
  });

  it('preserves the law and article identifiers and rejects unrelated destinations', () => {
    const reference = { law: 'ν. 123/2026', unit: 'άρθρο 4' };
    const href = 'https://appofasi.gr' + lawPath(reference);
    expect(parseLawLink(href)).toEqual(reference);
    expect(draftPayload({ laws: [{ label: 'Law', href }] }).laws).toEqual([{ label: 'Law', ...reference }]);
    expect(parseLawLink('https://example.com/laws#law=1')).toBeNull();
    expect(parseLawLink('/laws#sources')).toBeNull();
  });

  it('adds and removes numbered articles and explains conversion', () => {
    function Editor() {
      const [draft, onChange] = React.useState(newDraft);
      return React.createElement(InitiativeFields, { draft, onChange, converting: true });
    }
    act(() => root.render(React.createElement(Editor)));
    const click = text => act(() => Array.from(host.querySelectorAll('button')).find(b => b.textContent.includes(text)).click());
    expect(host.textContent).toContain('Οι προηγούμενες ψήφοι δεν μεταφέρονται');
    click('Προσθήκη άρθρου');
    expect(host.textContent).toContain('Άρθρο 2');
    click('Αφαίρεση άρθρου 1');
    expect(host.querySelectorAll('fieldset')).toHaveLength(1);
    expect(host.textContent).not.toContain('Άρθρο 2');
  });

  it('shows support independently of votes and allows withdrawal', () => {
    const onSupport = jest.fn();
    const post = { legislation: newDraft(), supportCount: 7, supported: true, upvotes: 100, status: 'open' };
    act(() => root.render(React.createElement(InitiativeReader, { post, user: { id: 2 }, onSupport })));
    expect(host.textContent).toContain('Υποστήριξη στην Απόφαση · 7');
    expect(host.textContent).toContain('δεν αποτελεί επίσημη υπογραφή');
    expect(host.querySelector('button').textContent).toBe('Απόσυρση υποστήριξης');
    act(() => host.querySelector('button').click());
    expect(onSupport).toHaveBeenCalledTimes(1);
  });
});
