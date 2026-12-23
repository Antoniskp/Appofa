import { renderToStaticMarkup } from 'react-dom/server';
import PoliticalLeadersPage, { generateMetadata } from '@/app/(statics)/political-leaders/page';
import { useAuth } from '@/lib/auth-context';
import { SITE_URL } from '@/lib/seo';
import { politicalLeaders as copy } from '../messages/el.json';

jest.mock('next-intl/server', () => ({
  getTranslations: async namespace => require('next-intl').useTranslations(namespace),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));

test('guests can compare public teams and return to their own team after joining or signing in', async () => {
  useAuth.mockReturnValue({ user: null, loading: false });
  const html = renderToStaticMarkup(await PoliticalLeadersPage());
  expect(html).toContain(copy.advisory);
  expect(html).toContain(copy.independence);
  expect(html).toContain(copy.participation);
  expect(html.indexOf('id="dream-team"')).toBeLessThan(html.indexOf('id="programme"'));
  expect(html).toContain('bg-charcoal');
  expect(html).toContain('href="/dream-team/gr?tab=explore"');
  expect(html).toContain('href="/dream-team/gr?tab=results"');
  const editor = encodeURIComponent('/dream-team/gr?tab=formations&new=1');
  expect(html).toContain(`href="/register?next=${editor}"`);
  expect(html).toContain(`href="/login?next=${editor}"`);
  expect(html).toContain(`href="/register?next=${editor}%26role%3Dypoyrgos-ygeias"`);
});

test('members can go directly to their formations, propose measures and compare policies', async () => {
  useAuth.mockReturnValue({ user: { id: 1 }, loading: false });
  const html = renderToStaticMarkup(await PoliticalLeadersPage());
  expect(html).toContain('href="/dream-team/gr?tab=formations&amp;new=1"');
  const { positions } = require('../config/governmentPositions.json');
  const roles = [...html.matchAll(/&amp;role=([^"]+)/g)].map(match => match[1]);
  expect(new Set(roles).size).toBe(4);
  for (const role of roles) expect(positions.some(p => p.slug === role)).toBe(true);
  expect(html).toContain('href="/suggestions/new"');
  expect(html).toContain('href="/positions"');
  for (const path of ['/progress', '/elections/political-parties?claim=1#party-claim', '/elections/political-parties', '/candidates', '/map?layer=issues', '/polls/create', '/users']) {
    expect(html).toContain(`href="${path}"`);
  }
  expect(html).not.toContain('href="/register');
});

test.each(['el', 'en', 'ro'])('the %s invitation covers publishing and listening to citizens', locale => {
  const { politicalLeaders } = require(`../messages/${locale}.json`);
  for (const key of ['team', 'programme', 'research', 'accountability']) {
    expect(politicalLeaders[key]).toEqual(expect.objectContaining({
      title: expect.any(String), detail: expect.any(String), action: expect.any(String),
    }));
  }
  for (const key of ['bus', 'healthcare']) {
    for (const step of ['title', 'identify', 'ask', 'propose', 'report']) expect(politicalLeaders[key][step]).toBeTruthy();
  }
  expect(politicalLeaders.verification).toBeTruthy();
  expect(politicalLeaders.participation).toBeTruthy();
});

test('the invitation has its own public title and canonical URL', async () => {
  const metadata = await generateMetadata();
  expect(metadata.openGraph.title).toBe(copy.title);
  expect(metadata.alternates.canonical).toBe(`${SITE_URL}/political-leaders`);
});
