/** @jest-environment <rootDir>/jest-jsdom-env.js */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { useAuth } from '@/lib/auth-context';
import { messageAPI } from '@/lib/api/messages';
import { locationAPI } from '@/lib/api/locations';
import { suggestionAPI } from '@/lib/api/suggestions';
import { SITE_URL } from '@/lib/seo';
import InvitationsPage from '@/app/(statics)/invitations/page';
import InvitationPage, { generateMetadata } from '@/app/(statics)/invitations/[role]/page';
import { invitationPath, invitationRoles } from '@/lib/invitationRoutes';
import Invitation from '@/app/(statics)/invitations/Invitation';
import { invitations, invitationMetadata } from '@/app/(statics)/invitations/directory';
import { InterestForm } from '@/app/(statics)/invitations/Participation';
import copy from '@/app/(statics)/invitations/el.json';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('next-intl/server', () => ({
  getLocale: async () => 'el',
  getTranslations: async namespace => require('next-intl').useTranslations(namespace),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api/messages', () => ({ messageAPI: { create: jest.fn() } }));
jest.mock('@/lib/api/locations', () => ({ locationAPI: { getAll: jest.fn() } }));
jest.mock('@/lib/api/suggestions', () => ({ suggestionAPI: { getProgress: jest.fn() } }));

const roles = ['reporters', 'technologists', 'economists', 'legal-professionals', ...invitationRoles];

test('six navigable categories feature the citizen invitation first and include each invitation once', async () => {
  const hub = document.createElement('div');
  hub.innerHTML = renderToStaticMarkup(await InvitationsPage());
  const sections = hub.querySelectorAll('section[id]');
  expect(sections).toHaveLength(6);
  for (const section of sections) {
    expect(section.querySelector('h2').textContent).toBe(copy.categories[section.id]);
    expect(hub.querySelector(`nav a[href="#${section.id}"]`)).toBeTruthy();
    expect(section.querySelector('li a')).toBeTruthy();
  }
  const links = [...hub.querySelectorAll('section[id] li a')];
  expect(links).toHaveLength(16);
  expect(links[0].getAttribute('href')).toBe('/invitations/citizens');
  expect(links[0].textContent).toContain(copy.startHere);
  const town = links[0].querySelector('svg[viewBox="0 0 540 270"]');
  expect(town.getAttribute('aria-hidden')).toBe('true');
  for (const shape of town.querySelectorAll('use')) {
    expect(town.querySelector(shape.getAttribute('href'))).toBeTruthy();
  }
  expect(links.map(link => link.getAttribute('href')).sort()).toEqual(Object.keys(invitations).map(invitationPath).sort());
});

test.each(['missing', 'creators', 'constructor'])('rejects unknown and duplicate invitation path %s', async role => {
  const props = { params: Promise.resolve({ role }) };
  await expect(InvitationPage(props)).rejects.toThrow('404');
  await expect(generateMetadata(props)).rejects.toThrow('404');
});

test.each(roles)('%s offers an account destination and a guest contribution route', async role => {
  const page = await Invitation({ role });
  const { links } = invitations[role];
  const destination = {
    reporters: '/my-news?create=1',
    technologists: '/feedback',
    economists: '/articles/new?type=analysis',
    'legal-professionals': '/articles/new?type=analysis',
    citizens: '/suggestions/new',
    students: '/suggestions/new',
    'greeks-abroad': '/suggestions/new',
    healthcare: '/suggestions/new',
    researchers: '/articles/new?type=analysis',
    'public-servants': '/suggestions/new',
    'local-government': '/polls/create',
    statisticians: '/polls/create',
    educators: '/polls/create',
    engineers: '/suggestions/new',
  }[role];
  useAuth.mockReturnValue({ user: null });
  const html = renderToStaticMarkup(page);
  expect(html).toContain('href="/invitations"');
  expect(html).toContain('href="#join"');
  expect(html).toContain('name="email"');
  const container = document.createElement('div');
  container.innerHTML = html;
  const join = container.querySelector('#join');
  const next = encodeURIComponent(destination);
  expect(join.querySelector('a').getAttribute('href')).toBe(`/register?next=${next}`);
  expect(join.querySelector('a').textContent).toBe(copy[role].register || copy.account.register);
  expect(join.querySelector('a[href^="/login"]').getAttribute('href')).toBe(`/login?next=${next}`);
  if (role === 'local-government') {
    expect(join.querySelector('form').closest('details')).toBeNull();
    expect(join.querySelector('[type=submit]').textContent).toBe(copy[role].form.send);
    expect(container.querySelector('a[href="#municipality"]')).toBeTruthy();
    expect(container.querySelectorAll('section details')).toHaveLength(6);
  } else {
    expect(join.querySelector('details:not([open]) form')).toBeTruthy();
  }
  for (const link of links) expect(html).toContain(`href="${link}"`);
  useAuth.mockReturnValue({ user: { id: 1 } });
  const signedIn = renderToStaticMarkup(page);
  container.innerHTML = signedIn;
  expect(container.querySelector('#join a').getAttribute('href')).toBe(destination);
  expect(container.querySelector('#join a').textContent).toBe(copy[role].action);
  expect(signedIn).not.toContain('/register?');
  expect(signedIn).not.toContain('name="email"');
  const metadata = invitationRoles.includes(role)
    ? await generateMetadata({ params: Promise.resolve({ role }) })
    : await invitationMetadata(role)();
  expect(metadata.alternates.canonical).toBe(SITE_URL + invitationPath(role));
});

test.each(['el', 'en', 'ro'])('every %s invitation has tasks and matching resource labels', locale => {
  const text = require(`../app/(statics)/invitations/${locale}.json`);
  expect(Object.keys(text.categories)).toEqual(Object.keys(copy.categories));
  expect(text.startHere).toBeTruthy();
  for (const role of roles) {
    for (const key of ['title', 'summary', 'headline', 'intro', 'action', 'access']) {
      expect(text[role][key]).toBeTruthy();
    }
    if (role === 'local-government') {
      expect(text[role].tasks).toHaveLength(4);
      expect(text[role].steps).toHaveLength(3);
      expect(text[role].faq).toHaveLength(6);
      expect(text[role].sample.milestones).toHaveLength(4);
      expect(Object.keys(text[role].search)).toEqual(Object.keys(copy[role].search));
    } else {
      expect(text[role].first).toBeTruthy();
      expect(text[role].links).toHaveLength(invitations[role].links.length);
      expect(text[role].tasks).toHaveLength(3);
    }
    for (const [task, detail] of text[role].tasks) {
      expect(detail).toBeTruthy();
      expect([text.form.subject, text[role].title, task].join(' · ').length).toBeLessThanOrEqual(200);
    }
  }
});

test('local invitation finds accented names and shows only location-specific progress', async () => {
  useAuth.mockReturnValue({ user: null });
  locationAPI.getAll.mockImplementation(async ({ type }) => ({
    locations: type === 'municipality' ? [{ id: 8, type, slug: 'athens', name_local: 'Αθήνα', name: 'Athens' }] : [],
  }));
  suggestionAPI.getProgress.mockResolvedValue({ data: [
    { id: 1, title: 'Square', location: { name: 'Athens' }, progress: { note: 'Work began' } },
    { id: 2, title: 'Other', progress: { note: 'National' } },
  ] });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    const page = await Invitation({ role: 'local-government' });
    await act(async () => root.render(page));
    expect(container.querySelector('a[href="/suggestions/1#proposal-progress"]')).toBeTruthy();
    expect(container.textContent).not.toContain('National');
    expect(locationAPI.getAll).not.toHaveBeenCalled();
    const input = container.querySelector('input[type=search]');
    const search = value => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await search('ΑΘΗΝΑ');
    expect(container.querySelector('a[href="/locations/athens"]')).toBeTruthy();
    await search('xyz');
    expect(container.textContent).toContain(copy['local-government'].search.empty);
    expect(locationAPI.getAll).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
  }
});

test.each([null, { username: 'test', email: 'account@example.org' }])('retains the proposal after an error and labels it on retry for %j', async user => {
  useAuth.mockReturnValue({ user, loading: false });
  messageAPI.create.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ success: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const tasks = copy.economists.tasks.map(([title]) => title);
  try {
    await act(async () => root.render(<InterestForm role="economists" title={copy.economists.title} tasks={tasks} labels={copy.form} />));
    const form = container.querySelector('form');
    if (!user) {
      form.elements.namedItem('name').value = 'Test';
      form.elements.email.value = 'guest@example.org';
    }
    expect(form.elements.task.required).toBe(false);
    if (user) form.elements.task.value = tasks[1];
    form.elements.message.value = 'Check the source';
    const send = () => act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await send();
    expect(container.querySelector('[role=alert]').textContent).toBe(copy.form.error);
    expect(form.elements.message.value).toBe('Check the source');
    await send();
    expect(messageAPI.create).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'contact', email: user?.email || 'guest@example.org', message: 'Check the source',
      subject: expect.stringContaining(copy.economists.title), metadata: { invitation: 'economists', task: user ? tasks[1] : copy.form.other },
    }));
    expect(container.querySelector('[role=status]').textContent).toBe(copy.form.sent);
  } finally {
    await act(async () => root.unmount());
  }
});
