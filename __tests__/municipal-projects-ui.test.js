/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { apiRequest } = require('@/lib/api/client');
const MunicipalProjects = require('../components/locations/MunicipalProjects').default;

let mockUser = null;
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/lib/api/client', () => ({ apiRequest: jest.fn() }));
jest.mock('next/link', () => ({ href, children }) => require('react').createElement('a', { href }, children));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const location = { id: 2, slug: 'town', name: 'Town' };
const current = {
  title: 'Town library', kind: 'project', category: 'education', status: 'study',
  milestone: 'Submit plans', target: '2000', date: '1999-05-01', budget: 1200, approved: null,
  source: 'City', url: 'https://example.org/', note: 'Plans ready', evidence: 'reported',
};
const project = { id: 3, isPublished: true, revision: 1, current };
let root, container;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mockUser = null;
  apiRequest.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(response, projectId) {
  apiRequest.mockResolvedValueOnce({ location, ...response });
  await act(async () => root.render(React.createElement(MunicipalProjects, { locationId: 2, projectId })));
}

test('each kind shows only its own records and budget', async () => {
  await render({ projects: [project,
    { ...project, id: 4, current: { ...current, kind: 'commitment', title: 'Town pledge', budget: 75 } },
    { ...project, id: 5, current: { ...current, kind: 'action', title: 'Town event', budget: 42 } },
  ] });
  const buttons = [...container.querySelectorAll('button[aria-pressed]')];
  expect(buttons.map(b => b.textContent)).toEqual(['Έργα (1)', 'Δεσμεύσεις (1)', 'Δράσεις (1)']);
  expect(container.querySelector('a').textContent).toContain('Town library');
  await act(async () => buttons[1].click());
  expect(container.querySelectorAll('a')).toHaveLength(1);
  expect(container.querySelector('a').textContent).toContain('Town pledge');
  expect(container.querySelector('dd').textContent).toContain('75');
  await act(async () => buttons[2].click());
  expect(container.querySelector('a').textContent).toContain('Town event');
  expect(container.querySelector('dd').textContent).toContain('42');
});

test('overview counts published projects only from the existing list request', async () => {
  const onCount = jest.fn();
  apiRequest.mockResolvedValueOnce({ location, projects: [project, { ...project, id: 4, isPublished: false }] });
  await act(async () => root.render(React.createElement(MunicipalProjects, { locationId: 2, onCount })));
  expect(onCount).toHaveBeenLastCalledWith(1);
  expect(apiRequest).toHaveBeenCalledTimes(1);
});

test('sorts all projects before truncation, keeps unknown amounts last and totals filtered results', async () => {
  const projects = [null, 0, 100, 25, 500].map((budget, id) => ({
    ...project, id: id + 1, supportScore: 2 - id,
    current: { ...current, title: 'Project ' + id, budget, approved: budget == null ? null : 500 - budget,
      date: '2025-01-0' + (id + 1), category: id === 4 ? 'water' : 'education' },
  }));
  await render({ projects });
  const choose = async value => {
    const select = container.querySelector('option[value="' + value + '"]').closest('select');
    await act(async () => {
      select.value = value;
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  };
  const order = () => Array.from(container.querySelectorAll('a h3'), heading => heading.textContent.match(/\d/)[0]).join('');
  for (const [value, expected] of Object.entries({
    'budget-desc': '4231', 'budget-asc': '1324', 'approved-desc': '1324', 'approved-asc': '4231',
    'supportScore-asc': '4321', 'supportScore-desc': '0123', 'date-desc': '4321', 'date-asc': '0123',
  })) {
    await choose(value);
    expect(order()).toBe(expected);
  }
  expect(container.querySelector('dd').textContent).toContain('625');
  const toggle = container.querySelector('button[aria-expanded="false"]');
  await act(async () => toggle.click());
  expect(order()).toBe('01234');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  await act(async () => toggle.click());
  expect(order()).toBe('0123');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  await choose('education');
  expect(container.querySelector('button[aria-expanded]')).toBeNull();
  expect(container.querySelector('dd').textContent).toContain('125');
});

test('public cards link to details and distinguish pending confirmation from a delay', async () => {
  await render({ projects: [project] });
  expect(apiRequest.mock.calls[0][0]).toBe('/api/locations/2/projects?includeDescendants=false');
  expect(container.querySelector('a').getAttribute('href')).toBe('/locations/town/projects/3');
  expect(container.textContent).toContain('Εκκρεμεί επιβεβαίωση προόδου');
  expect(container.querySelector('button')).toBeNull();
  expect(container.querySelectorAll('dd')[1].textContent).toBe('—');
});

test('staff can save a draft with no invented funding and the totals exclude it', async () => {
  await render({ projects: [], canManage: true });
  await act(async () => container.querySelector('button').click());
  const form = container.querySelector('form');
  for (const [name, value] of Object.entries(current)) form.elements.namedItem(name).value = value ?? '';
  apiRequest.mockResolvedValueOnce({ project: { ...project, isPublished: false } });
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  const [url, options] = apiRequest.mock.calls[1];
  expect(url).toBe('/api/locations/2/projects');
  expect(JSON.parse(options.body)).toMatchObject({ isPublished: false, approved: null, budget: 1200, target: '2000' });
  expect(container.textContent).toContain('Πρόχειρο');
  expect(container.querySelector('dl')).toBeNull();
});

test('project detail retains old milestones and requires a fresh update note', async () => {
  const history = [{ revision: 2, snapshot: current }, { revision: 1, snapshot: { ...current, target: '1998' } }];
  await render({ project, history, canManage: true }, 3);
  expect(container.querySelector('details').textContent).toContain('1998');
  expect(container.querySelectorAll('a[target="_blank"]')).toHaveLength(2);
  await act(async () => container.querySelector('button').click());
  expect(container.querySelector('[name="note"]').value).toBe('');
});

test('studies show page links and editors can add and remove them independently of the timeline', async () => {
  const map = { title: 'Site map', url: 'https://example.org/a.pdf#page=24', type: 'map', source: 'Town', description: 'Route' };
  const draft = { ...project, isPublished: false, current: { ...current, studies: [map] } };
  await render({ project: draft, history: [], canManage: true }, 3);
  expect(container.textContent).toContain('Μελέτες & Σχέδια');
  expect(container.querySelector('a[href$="#page=24"]').target).toBe('_blank');
  await act(async () => container.querySelector('button').click());
  const form = container.querySelector('form');
  const press = async text => act(async () => [...form.querySelectorAll('button')].find(b => b.textContent.includes(text)).click());
  await press('Προσθήκη συνδέσμου');
  const rows = form.querySelectorAll('fieldset fieldset');
  expect(rows).toHaveLength(2);
  expect(rows[0].querySelector('input[type=url]').value).toBe(map.url);
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  for (const [i, value] of ['Plan', 'https://example.org/a.pdf#page=88'].entries()) {
    const input = rows[1].querySelectorAll('input')[i];
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  }
  await press('Αφαίρεση συνδέσμου');
  apiRequest.mockResolvedValueOnce({ project: draft });
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  expect(JSON.parse(apiRequest.mock.calls[1][1].body).studies).toEqual([
    { type: 'study', title: 'Plan', url: 'https://example.org/a.pdf#page=88' },
  ]);
});

test('published projects display two independent choices and a file-enabled discussion', async () => {
  mockUser = { id: 8 };
  const blank = { positive: 0, negative: 0, neutral: 0, mine: null };
  const opinions = { support: blank, execution: { ...blank, mine: 'negative', negative: 1 } };
  apiRequest.mockResolvedValueOnce({ location, project, history: [], opinions })
    .mockResolvedValueOnce({ data: { comments: [], totalCount: 0 } });
  await act(async () => root.render(React.createElement(MunicipalProjects, { locationId: 2, projectId: 3 })));
  const [support, execution] = container.querySelectorAll('#participation fieldset');
  expect(support.textContent).toContain('Στηρίζετε το έργο');
  expect(execution.querySelector('[aria-pressed=true]').textContent).toContain('Όχι');
  expect(container.querySelector('input[type=file]').multiple).toBe(true);
  apiRequest.mockResolvedValueOnce({ opinions: { ...opinions, support: { ...blank, positive: 1, mine: 'positive' } } });
  await act(async () => support.querySelector('button').click());
  const [url, options] = apiRequest.mock.calls.at(-1);
  expect(url).toBe('/api/locations/2/projects/3/vote');
  expect(JSON.parse(options.body)).toEqual({ question: 'support', answer: 'positive' });
  expect(support.querySelector('[aria-pressed=true]').textContent).toContain('Ναι');
  expect(execution.querySelector('[aria-pressed=true]').textContent).toContain('Όχι');
});

test('draft details have no participation controls', async () => {
  await render({ project: { ...project, isPublished: false }, history: [], canManage: true }, 3);
  expect(container.querySelector('#participation')).toBeNull();
});

test.each([['country', 'greece', 'Greece'], ['international', 'europe', 'Europe']])(
  '%s admin uses the existing project form and links to the owning detail page', async (type, slug, name) => {
  mockUser = { id: 8, role: 'admin' };
  const country = { id: 1, slug, name, type };
  const national = { ...project, id: 9, current: { ...current, title: 'National infrastructure', authority: 'Ministry' } };
  const onCount = jest.fn();
  apiRequest.mockResolvedValueOnce({ location: country, projects: [], canManage: true });
  await act(async () => root.render(React.createElement(MunicipalProjects, { locationId: 1, onCount })));
  expect(apiRequest.mock.calls[0][0]).toBe('/api/locations/1/projects?includeDescendants=false');
  await act(async () => container.querySelector('button').click());
  const form = container.querySelector('form');
  for (const [name, value] of Object.entries(national.current)) form.elements.namedItem(name).value = value ?? '';
  form.elements.namedItem('isPublished').checked = true;
  apiRequest.mockResolvedValueOnce({ project: national });
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  expect(apiRequest.mock.calls[1][0]).toBe('/api/locations/1/projects');
  expect(JSON.parse(apiRequest.mock.calls[1][1].body)).toMatchObject({ title: 'National infrastructure', isPublished: true });
  expect(container.querySelector('a').getAttribute('href')).toBe('/locations/' + slug + '/projects/9');
  expect(onCount).toHaveBeenLastCalledWith(1);
});
