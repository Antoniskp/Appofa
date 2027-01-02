/* global document, window */
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => localStorage.setItem('appofa_country_entry_decision_v1', 'stay'));
});

async function openCompactNav(nav) {
  const toggle = nav.getByRole('button', { name: /Location page navigation/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

const calendarResponse = data => ({
  success: true,
  data,
  pagination: { page: 1, totalPages: data.length ? 1 : 0, total: data.length },
});

test('location dashboard provides useful routes and a scoped agenda', async ({ page, isMobile }, testInfo) => {
  const event = {
    id: 'event-1',
    title: 'Neighbourhood gathering',
    start: '2026-10-25T10:00:00Z',
    end: '2026-10-25T11:00:00Z',
    timezone: 'Europe/Athens',
    href: '/events/1',
    status: 'published',
  };
  await page.route('**/api/calendar?**', route => route.fulfill({ json: calendarResponse([event]) }));
  await page.goto('/locations/test-municipality');
  await expect(page.getByRole('region', { name: 'What’s happening now' })).toHaveCount(0);
  const activity = page.locator('#location-issues');
  const overview = page.getByRole('region', { name: 'Municipal overview' });
  await expect(overview).toHaveCount(0);
  const participation = page.locator('#location-content');
  await expect(participation.getByRole('tab')).toHaveCount(5);
  await expect(page.locator('#tab-issues')).toHaveAttribute('aria-selected', 'true');
  await expect(activity.getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/suggestions/new?locationId=3&type=problem');
  await participation.getByRole('tab', { name: /Proposals \(\d+\)/ }).click();
  await expect(activity).toBeHidden();
  await expect(page.locator('#location-proposals').getByRole('link', { name: 'Make a proposal' })).toHaveAttribute('href', '/suggestions/new?locationId=3');
  await participation.getByRole('tab', { name: /Municipal council topics \(\d+\)/ }).click();
  await expect(participation.getByRole('link', { name: /Open votes \(\d+\)/ })).toHaveAttribute('href', '/civic-questions?locationId=3');
  await expect(participation.locator('a[href="/civic-questions?locationId=3&status=closed"]')).toBeVisible();
  await page.locator('#tab-elections').click();
  await expect(page.locator('#tabpanel-elections')).toContainText('test-councillor');
  await page.locator('#tab-issues').click();
  const people = page.locator('#location-roles');
  await expect(people.getByRole('link', { name: 'e2e-mayor' })).toBeVisible();
  await expect(people.getByRole('link', { name: /test-councillor.*2030/ })).toBeVisible();
  await expect(people.getByText('Municipal councillor', { exact: true })).toBeVisible();
  const organizations = page.locator('#location-organizations');
  await expect(organizations.getByRole('link', { name: 'Civic Policy Lab' })).toHaveAttribute('href', '/organizations/civic-policy-lab');
  await expect(page.locator('#location-announcements')).toContainText('Town hall hours this week');
  await expect(activity.getByRole('link', { name: 'Broken light on Oak Street' })).toBeVisible();
  await expect(activity.getByRole('button', { name: 'Needs a response' })).toHaveCount(0);
  const explorer = page.getByRole('region', { name: 'Explore the area', exact: true });
  await expect(explorer).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Location page navigation' });
  if (isMobile) await openCompactNav(nav);
  await expect(nav.getByRole('link', { name: 'Map', exact: true })).toHaveAttribute('href', '#location-map');
  await page.getByRole('link', { name: 'Contact the municipality' }).click();
  await expect(page).toHaveURL(/#location-services$/);
  await expect(page.getByRole('region', { name: 'Local information and services' }).getByRole('link', { name: '+302100000000' })).toHaveAttribute('href', 'tel:+302100000000');
  await page.screenshot({ path: testInfo.outputPath('location-dashboard.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await activity.getByRole('button', { name: 'Hide map' }).click();
  await expect(explorer).toHaveCount(0);
  await activity.getByRole('button', { name: 'View on map' }).click();
  await expect(page).toHaveURL(/[?&]map=issues#location-map$/);
  await expect(page.getByRole('region', { name: 'Explore the area', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Cameras/ }).click();
  await expect(page).toHaveURL(/[?&]map=cameras#location-map$/);
  await page.reload();
  await expect(page.locator('#map-tab-cameras')).toHaveAttribute('aria-selected', 'true');
  const cameraSection = page.locator('#map-panel-cameras');
  await expect(cameraSection.getByText('Harbour camera', { exact: true })).toBeVisible();
  await expect(cameraSection.locator('a[href="https://camera.example/harbour"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back to list' }).click();
  await expect(page).toHaveURL(/#location-content$/);
  await expect(page.getByRole('region', { name: 'Explore the area', exact: true })).toHaveCount(0);
  if (isMobile) await openCompactNav(nav);
  await nav.getByRole('link', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/#location-calendar$/);
  const calendar = page.locator('#location-calendar');
  await expect(calendar).toBeInViewport();
  await expect(page.locator('#tab-events')).toHaveCount(0);
  const mobile = testInfo.project.name === 'mobile';
  await expect(calendar.getByRole('button', { name: mobile ? 'List' : 'Month', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const filters = calendar.getByRole('button', { name: 'Filters' });
  await expect(calendar.locator('#calendar-categories')).toBeHidden();
  await filters.click();
  await expect(calendar.locator('#calendar-categories')).toBeVisible();
  await filters.click();
  await expect(calendar.locator('#calendar-categories')).toBeHidden();
  await page.goto('/locations/test-municipality#municipal-overview');
  await expect(page).toHaveURL(/#location-content$/);
  await page.goto('/locations/test-municipality?tab=events#location-content');
  await expect(page).toHaveURL(/#location-calendar$/);
  await expect(calendar).toBeInViewport();
});

test('location dashboard navigation preserves proposals from list to map and back', async ({ page }) => {
  await page.goto('/locations/test-municipality?tab=proposals&map=list#location-content');
  const proposals = page.locator('#location-proposals');
  await expect(page.locator('#tab-proposals')).toHaveText('Proposals (1)');
  await expect(page.locator('#tab-issues')).toHaveText('Issues (3)');
  await expect(proposals).toContainText('New town garden');
  await expect(proposals).not.toContainText('Broken light on Oak Street');
  await proposals.getByRole('button', { name: 'View on map' }).click();
  await expect(page.locator('#map-tab-proposals')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#map-panel-proposals')).toContainText('New town garden');
  await page.getByRole('button', { name: 'Back to list' }).click();
  await expect(proposals).toBeVisible();
  await expect(page.locator('#location-map')).toBeHidden();
  await page.locator('#tab-polls').click();
  await expect(page.locator('#tab-polls')).toContainText('Community polls');
  await expect(page.locator('#tabpanel-polls')).toContainText('Active (1)');
});

test('location dashboard navigation follows sections, opens tabs and restores shared links', async ({ page, isMobile }) => {
  await page.route('**/api/locations/3/entities?updates=preview', async route => {
    const response = await route.fetch();
    const entities = await response.json();
    entities.updateCounts = { all: 2, news: 1, articles: 1 };
    entities.articles = [
      { id: 21, type: 'news', title: 'Local news item', createdAt: '2026-01-02' },
      { id: 22, type: 'analysis', title: 'Recent analysis', createdAt: '2026-01-03' },
    ];
    await route.fulfill({ response, json: entities });
  });
  await page.goto('/locations/test-municipality?map=list');
  const nav = page.getByRole('navigation', { name: 'Location page navigation' });
  const link = name => nav.getByRole('link', { name });
  const expectCurrent = name => isMobile
    ? expect(nav.getByRole('button')).toHaveAccessibleName('Location page navigation ' + name)
    : expect(link(name)).toHaveAttribute('aria-current', 'location');
  async function navigate(name) {
    if (isMobile) await openCompactNav(nav);
    await link(name).click();
  }
  if (isMobile) await openCompactNav(nav);
  await expect(link('Updates 2')).toBeVisible();
  await expect(link('Map')).toBeVisible();
  await expectCurrent('Participation');
  await expect(link('Overview')).toHaveCount(0);
  await expect(page.locator('#municipal-overview')).toHaveCount(0);
  const targets = await nav.getByRole('link').evaluateAll(links => links.map(anchor => anchor.hash.slice(1)));
  const primary = [
    'location-content', 'location-updates', 'location-projects',
    'location-contacts', 'location-local-info', 'location-map', 'location-calendar',
  ];
  expect(targets).toEqual(isMobile ? [...primary, 'location-people', 'location-content', 'location-wall'] : primary);
  const pageOrder = await page.locator(primary.map(id => '#' + id).join(',')).evaluateAll(nodes => nodes.map(node => node.id));
  expect(pageOrder).toEqual(primary);
  await link('Participation').click();
  await expectCurrent('Participation');
  await page.locator('#tab-polls').click();
  await expect(page.locator('#tab-polls')).toHaveAttribute('aria-selected', 'true');
  await expectCurrent('Participation');
  await navigate('Projects, commitments & actions');
  await expect(page).toHaveURL(/#location-projects$/);
  await expect(page.locator('#location-projects')).toBeInViewport();
  await expectCurrent('Projects, commitments & actions');
  await navigate('Municipality');
  await expect(page).toHaveURL(/#location-contacts$/);
  await expectCurrent('Municipality');
  const municipality = page.getByRole('region', { name: 'Municipality', exact: true });
  await expect(municipality.locator('#location-questions')).toHaveCount(0);
  await expect(municipality.locator('#location-roles')).toBeVisible();
  await navigate('Information');
  await expect(page).toHaveURL(/#location-local-info$/);
  await expectCurrent('Information');
  await expect.poll(() => nav.evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(0);
  for (const id of ['location-questions', 'location-roles']) {
    await page.goto(new URL('#' + id, page.url()).href);
    await page.reload();
    await expect(page.locator('#' + id)).toBeInViewport();
    await expectCurrent(id === 'location-questions' ? 'Participation' : 'Municipality');
    if (id === 'location-roles') {
      // Browser scroll restoration can overlap with a late poll card render.
      const roles = page.locator('#location-roles');
      const top = () => roles.evaluate(node => Math.round(node.getBoundingClientRect().top));
      await page.locator('#location-content').evaluate(node => {
        window.scrollBy({ top: -100, behavior: 'instant' });
        node.style.paddingBottom = '240px';
      });
      await expect.poll(top).toBeLessThan(180);
      await expectCurrent('Municipality');
      // The anchor must not pull the visitor back after manual navigation.
      await page.keyboard.press('Home');
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expectCurrent('Participation');
    }
  }
  await navigate('Map');
  await expect(page.locator('#location-map')).toBeVisible();
  await expect(page).toHaveURL(/map=issues&tab=council#location-map$/);
  await navigate('Calendar');
  await expect(page.locator('#location-calendar')).toBeInViewport();
  await expectCurrent('Calendar');
  await navigate('Updates 2');
  await expect(page).toHaveURL(/#location-updates$/);
  const updates = page.locator('#location-updates');
  await expect(page.locator('#location-content #tab-news, #location-content #tab-articles')).toHaveCount(0);
  await expect(updates.locator('article h3')).toHaveText(['Recent analysis', 'Local news item']);
  await updates.getByRole('button', { name: 'Articles (1)' }).click();
  await expect(updates.locator('article h3')).toHaveText(['Recent analysis']);
  await expect(updates.getByRole('link', { name: 'View all articles' })).toHaveAttribute('href', '/locations/test-municipality/updates?filter=articles');
  await page.reload();
  await expect(updates.getByRole('button', { name: 'Articles (1)' })).toHaveAttribute('aria-pressed', 'true');
  await expectCurrent('Updates');
  await page.goto('/locations/test-municipality?tab=news#location-content');
  await expect(page).toHaveURL(/updates=news#location-updates$/);
  await expect(updates.locator('article h3')).toHaveText(['Local news item']);
  const more = nav.getByRole('button', { name: isMobile ? /Location page navigation/ : 'More' });
  await more.click();
  await expect(link('Discussion')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(link('Discussion')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('agenda distinguishes failures from an empty calendar and supports retry', async ({ page }) => {
  let failing = true;
  await page.route('**/api/calendar?**', route => route.fulfill(failing
    ? { status: 503, json: { success: false, message: 'Unavailable' } }
    : { json: calendarResponse([]) }));
  await page.goto('/locations/test-municipality');
  const calendar = page.locator('#location-calendar');
  await expect(calendar.getByText('Couldn’t load events.')).toBeVisible();
  failing = false;
  await calendar.getByRole('button', { name: 'Try again' }).click();
  await expect(calendar.getByText('Couldn’t load events.')).toHaveCount(0);
});

test('an assigned mayor can filter the queue and reach the response editor', async ({ page }) => {
  const login = await page.request.post('/api/auth/login', { data: { email: 'mayor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  await page.goto('/locations/test-municipality');
  const queue = page.locator('#location-issues');
  await queue.getByRole('button', { name: 'Needs a response' }).click();
  await queue.getByRole('combobox', { name: 'Issue category', exact: true }).selectOption('broken_lighting');
  await page.locator('#tab-polls').click();
  await page.locator('#tab-issues').click();
  await expect(queue.getByRole('combobox', { name: 'Issue category', exact: true })).toHaveValue('broken_lighting');
  const reply = queue.getByRole('link', { name: 'Respond', exact: true });
  await expect(reply).toHaveCount(1);
  await reply.click();
  await expect(page).toHaveURL(/#proposal-progress$/);
  await expect(page.getByRole('button', { name: 'Publish progress' })).toBeVisible();
});

test('location navigation and actions share the municipal layout across area types', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    let reference;
    for (const slug of ['test-municipality', 'greece', 'attica', 'gr-electoral-athens-a', 'test-international']) {
      await page.goto('/locations/' + slug);
      const nav = page.locator('#location-overview + nav');
      if (width === 390) await openCompactNav(nav);
      await expect(nav.locator('a[href="#location-content"]')).toBeVisible();
      const elements = page.locator('#location-overview, #location-overview a[href*="type=problem"], #location-overview + nav, #location-content [role="tablist"]');
      await expect(elements).toHaveCount(4);
      const styles = await elements.evaluateAll(nodes => nodes.map(node => {
        const { display, padding, borderRadius, backgroundColor } = window.getComputedStyle(node);
        return { display, padding, borderRadius, backgroundColor };
      }));
      if (!reference) reference = styles;
      expect(styles).toEqual(reference);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const expected = ['location-content', 'location-updates', 'location-projects',
        'location-contacts', 'location-local-info', 'location-calendar'];
      await expect(page.locator('#location-calendar')).toBeAttached();
      const anchors = await nav.locator('a').evaluateAll(nodes => nodes.map(node => node.hash.slice(1)));
      expect(anchors.filter(id => id !== 'location-map')).toEqual([...expected, 'location-people', 'location-content', 'location-wall']);
      expect(await page.locator(expected.map(id => '#' + id).join(',')).evaluateAll(nodes => nodes.map(node => node.id))).toEqual(expected);
      expect(await page.locator('#location-content [role="tab"]').evaluateAll(nodes => nodes.map(node => node.id)))
        .toEqual(['tab-issues', 'tab-proposals', 'tab-polls', 'tab-council', 'tab-elections']);
      await nav.locator('a[href="#location-contacts"]').click();
      await expect(page.locator('#location-roles')).toBeInViewport();
    }
  }
});
