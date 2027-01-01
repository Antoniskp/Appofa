/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const messages = require('../messages/en.json');
const { electoralDistrictAPI } = require('@/lib/api/locations');
const ProfileElectoralDistrictSelect = require('@/components/profile/ProfileElectoralDistrictSelect').default;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next-intl', () => ({ useTranslations: namespace => (key, values = {}) => {
  const messages = require('../messages/en.json');
  const section = namespace.split('.').reduce((object, segment) => object[segment], messages);
  return section[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
} }));
jest.mock('@/lib/api/locations', () => ({ electoralDistrictAPI: { getMunicipalityDistricts: jest.fn() } }));

const athens = { slug: 'gr-electoral-athens-a' };
const arta = { slug: 'gr-electoral-arta' };
const response = (...districts) => ({ success: true, districts });
const text = messages.profile.electoral_district;
let container;
let root;

async function render(props) {
  await act(async () => root.render(React.createElement(ProfileElectoralDistrictSelect, { onChange: jest.fn(), ...props })));
}

beforeEach(() => {
  electoralDistrictAPI.getMunicipalityDistricts.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test('shows the sole municipality match while leaving the profile in automatic mode', async () => {
  electoralDistrictAPI.getMunicipalityDistricts.mockResolvedValue(response(athens));
  await render({ homeLocationId: 10 });

  const select = container.querySelector('select');
  expect(select.value).toBe('');
  expect(container.querySelector('[role="status"]').textContent).toBe(text.resolved.replace('{district}', 'Α΄ Αθηνών'));
  expect(electoralDistrictAPI.getMunicipalityDistricts).toHaveBeenCalledWith(10);
});

test('recognizes the existing Κεφαλληνίας record linked to Ithaki', async () => {
  electoralDistrictAPI.getMunicipalityDistricts.mockResolvedValue(response(
    { slug: 'kefalonia', code: 'ED-32', name_local: 'Κεφαλληνίας' },
    { slug: 'gr-electoral-cephalonia' },
  ));
  await render({ homeLocationId: 77, homeLocation: { slug: 'ithaca' } });

  expect(container.querySelector('select').value).toBe('');
  expect(container.querySelector('[role="status"]').textContent).toBe(text.resolved.replace('{district}', 'Κεφαλληνίας'));
});

test('allows a manual choice for multiple matches and ignores a stale lookup after a move', async () => {
  let finishFirstLookup;
  electoralDistrictAPI.getMunicipalityDistricts
    .mockReturnValueOnce(new Promise(resolve => { finishFirstLookup = resolve; }))
    .mockResolvedValueOnce(response(athens, arta));
  const onChange = jest.fn();
  await render({ homeLocationId: 10, onChange });
  await render({ homeLocationId: 20, onChange });
  await act(async () => finishFirstLookup(response(athens)));
  expect(container.querySelector('[role="status"]').textContent).toBe(text.multiple_matches);

  const select = container.querySelector('select');
  await act(async () => {
    select.value = arta.slug;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ target: select }));
  await render({ homeLocationId: 20, value: arta.slug, onChange });
  expect(select.value).toBe(arta.slug);
  expect(container.querySelector('[role="status"]').textContent).toBe(text.manual);
});

test('leaves manual selection available without a mapping', async () => {
  electoralDistrictAPI.getMunicipalityDistricts.mockResolvedValue(response());
  await render({ homeLocationId: 10 });
  expect(container.querySelector('[role="status"]').textContent).toBe(text.no_match);
  expect(container.querySelector(`option[value="${athens.slug}"]`)).toBeTruthy();
});

test('a voting declaration displays the mapped district without a manual override', async () => {
  electoralDistrictAPI.getMunicipalityDistricts.mockResolvedValue(response(arta));
  await render({ homeLocationId: 99, locked: true });
  expect(electoralDistrictAPI.getMunicipalityDistricts).toHaveBeenCalledWith(99);
  expect(container.querySelector('select')).toBeNull();
  expect(container.querySelector('[role="status"]').textContent).toContain('Άρτας');
});
