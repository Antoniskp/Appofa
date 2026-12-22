/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const { organizationAPI } = require('@/lib/api/organizations');
const PartyBallots = require('@/components/organization/PartyBallots').default;
jest.mock('next-intl', () => ({ useTranslations: () => key => key, useLocale: () => 'el' }));
jest.mock('@/lib/api/organizations', () => ({ organizationAPI: { getBallots: jest.fn(), ballotPeople: jest.fn(), saveBallot: jest.fn() } }));

const districts = [{ id: 8, name: 'North' }];
const person = { name: 'Alex Smith', slug: 'alex', personId: 5 };
const added = { firstName: 'Άννα', lastName: 'Παππά' };
const published = [{ ...person, name: 'Άννα Παππά', slug: 'anna', personId: 6 }, person];
let container, root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});
const button = label => Array.from(container.querySelectorAll('button')).find(el => el.textContent === label);

test('a representative searches, adds, reorders, saves and confirms publication', async () => {
  organizationAPI.getBallots.mockResolvedValue({ data: { districts, ballots: [] } });
  organizationAPI.ballotPeople.mockResolvedValue({ data: [person] });
  organizationAPI.saveBallot.mockResolvedValueOnce({ data: { districtId: 8, version: 1, draft: [added, person] } })
    .mockResolvedValueOnce({ data: { districtId: 8, version: 2, published, publishedAt: new Date() } });
  jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  await act(async () => root.render(createElement(PartyBallots, { organizationId: 3, canEdit: true })));
  const select = container.querySelector('select');
  await act(async () => {
    select.value = '8';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const input = container.querySelector('[type=search]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Alex');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
  expect(organizationAPI.ballotPeople).toHaveBeenCalledWith(3, 'Alex');
  await act(async () => button('add').click());
  const form = container.querySelector('form');
  form.elements.firstName.value = added.firstName;
  form.elements.lastName.value = added.lastName;
  await act(async () => form.querySelector('button').click());
  await act(async () => button('↓').click());
  await act(async () => button('save').click());
  expect(organizationAPI.saveBallot).toHaveBeenCalledWith(3, 8, { version: 0, action: 'draft', entries: [added, { personId: 5 }] });
  await act(async () => button('publish').click());
  expect(organizationAPI.saveBallot).toHaveBeenCalledTimes(1);
  await act(async () => button('publish').click());
  expect(organizationAPI.saveBallot).toHaveBeenLastCalledWith(3, 8, { version: 1, action: 'publish', entries: [added, { personId: 5 }] });
  expect(container.querySelector('article a').getAttribute('href')).toBe('/persons/anna');
});

test('public view lists published people in order without management controls', async () => {
  organizationAPI.getBallots.mockResolvedValue({ data: { districts, ballots: [{ districtId: 8, published, publishedAt: new Date() }] } });
  await act(async () => root.render(createElement(PartyBallots, { organizationId: 3, canEdit: false })));
  expect(organizationAPI.getBallots).toHaveBeenLastCalledWith(3, false);
  expect([...container.querySelectorAll('article a')].map(a => a.textContent)).toEqual(['Άννα Παππά', 'Alex Smith']);
  expect(container.querySelector('button')).toBeNull();
});
