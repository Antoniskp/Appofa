/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Records = require('@/components/profile/MunicipalDeclarations').default;
const Reviews = require('@/components/moderator/DeclarationReviews').default;
const { authAPI } = require('@/lib/api');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 8 } }) }));
jest.mock('@/lib/api', () => ({
  authAPI: {
    getDeclarations: jest.fn(), submitDeclaration: jest.fn(),
    getDeclarationReviews: jest.fn(), reviewDeclaration: jest.fn(),
  },
}));
jest.mock('@/components/ui/LocationSelector', () => props =>
  require('react').createElement('button', { id: props.id, onClick: () => props.onChange(17) }, 'Ιθάκη'));

let root, container;
const voter = { id: 1, kind: 'voter', status: 'declared', slot: 'current', municipality: { id: 17, name_local: 'Ιθάκη' }, declaredAt: '2027-01-01' };
const select = selector => container.querySelector(selector);
const button = text => [...container.querySelectorAll('button')].find(item => item.textContent === text);
const click = element => act(async () => element.click());

beforeEach(() => {
  jest.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test('the voter declaration requires consent, locks and leaves residence independently editable', async () => {
  authAPI.getDeclarations.mockResolvedValue({ data: [] });
  authAPI.submitDeclaration.mockResolvedValueOnce({ data: [voter] })
    .mockResolvedValueOnce({ data: [{ ...voter, id: 2, status: 'pending', requestedAt: '2027-01-02' }] });
  await act(async () => root.render(React.createElement(Records)));
  await click(select('#declaration-voter'));
  expect(button('Δήλωση και κλείδωμα').disabled).toBe(true);
  await click(container.querySelectorAll('input')[1]);
  await click(button('Δήλωση και κλείδωμα'));
  expect(authAPI.submitDeclaration).toHaveBeenCalledWith({ id: null, kind: 'voter', action: 'declare', locationId: 17, accepted: true });
  expect(select('#declaration-voter')).toBeNull();
  expect(select('#declaration-resident')).toBeTruthy();
  expect(button('Αίτημα αλλαγής δήμου')).toBeTruthy();
  await click(button('Ζήτησε επιβεβαίωση'));
  expect(authAPI.submitDeclaration).toHaveBeenLastCalledWith({ id: 1, kind: 'voter', action: 'request' });
  expect(container.textContent).toContain('Σε αναμονή ελέγχου');
  expect(button('Ακύρωση αιτήματος')).toBeTruthy();
});

test('reviewing a voter requires checking evidence, then refreshes the queue', async () => {
  const request = { ...voter, status: 'pending', requestedAt: '2027-01-02', applicant: { id: 8, username: 'citizen' } };
  authAPI.getDeclarationReviews.mockResolvedValueOnce({ data: { rows: [request], count: 1 } })
    .mockResolvedValueOnce({ data: { rows: [], count: 0 } });
  await act(async () => root.render(React.createElement(Reviews)));
  expect(button('Έγκριση').disabled).toBe(true);
  expect(select('option[value="personal"]')).toBeNull();
  await act(async () => {
    select('select').value = 'evidence';
    select('select').dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click(button('Έγκριση'));
  expect(authAPI.reviewDeclaration).toHaveBeenCalledWith(1, { action: 'approve', method: 'evidence' });
  expect(container.textContent).toContain('Δεν υπάρχουν εγγραφές');
});
