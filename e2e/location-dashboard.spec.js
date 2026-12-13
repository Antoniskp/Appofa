/* global document, window */
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => localStorage.setItem('appofa_country_entry_decision_v1', 'stay'));
});

const calendarResponse = data => ({
  success: true,
  data,
  pagination: { page: 1, totalPages: data.length ? 1 : 0, total: data.length },
});

test('location dashboard provides useful routes and a scoped agenda', async ({ page }, testInfo) => {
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
  const dashboard = page.locator('#tabpanel-recent');
  const cookies = page.getByRole('button', { name: 'Reject Non-Essential' });
  if (await cookies.isVisible()) await cookies.click();
  const activity = page.getByRole('region', { name: 'Issues and proposals' });
  await expect(dashboard.getByText('Neighbourhood gathering')).toBeVisible();
  await expect(dashboard.getByRole('link', { name: 'Town hall hours this week' })).toBeVisible();
  await expect(dashboard.getByRole('article').filter({ hasText: 'Improve our local park' }).locator('time')).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Track local issues' }).click();
  await expect(activity.getByRole('link', { name: 'Broken light on Oak Street' })).toBeVisible();
  await expect(activity.getByRole('button', { name: 'Needs a response' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Explore the area', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Contact the municipality' }).click();
  await expect(page).toHaveURL(/#location-contacts$/);
  await expect(page.getByRole('region', { name: 'Municipality and services' }).getByRole('link', { name: '+302100000000' })).toHaveAttribute('href', 'tel:+302100000000');
  await page.screenshot({ path: testInfo.outputPath('location-dashboard.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'View on map' }).click();
  await expect(page).toHaveURL(/\?map=issues#location-map$/);
  await expect(page.getByRole('region', { name: 'Explore the area', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Cameras/ }).click();
  await expect(page).toHaveURL(/\?map=cameras#location-map$/);
  await page.reload();
  await expect(page.locator('#map-tab-cameras')).toHaveAttribute('aria-selected', 'true');
  const cameraSection = page.locator('#map-panel-cameras');
  await expect(cameraSection.getByText('Harbour camera', { exact: true })).toBeVisible();
  await expect(cameraSection.locator('a[href="https://camera.example/harbour"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back to list' }).click();
  await expect(page).toHaveURL(/#location-content$/);
  await expect(page.getByRole('region', { name: 'Explore the area', exact: true })).toHaveCount(0);
  await dashboard.getByRole('link', { name: 'Full calendar' }).click();
  await expect(page.locator('#tabpanel-events')).toBeVisible();
});

test('agenda distinguishes failures from an empty calendar and supports retry', async ({ page }) => {
  let failing = true;
  await page.route('**/api/calendar?**', route => route.fulfill(failing
    ? { status: 503, json: { success: false, message: 'Unavailable' } }
    : { json: calendarResponse([]) }));
  await page.goto('/locations/test-municipality');
  const dashboard = page.locator('#tabpanel-recent');
  await expect(dashboard.getByText('The calendar is currently unavailable.')).toBeVisible();
  failing = false;
  await dashboard.getByRole('button', { name: 'Try again' }).click();
  await expect(dashboard.getByText('The calendar is currently unavailable.')).toHaveCount(0);
});

test('an assigned mayor can filter the queue and reach the response editor', async ({ page }) => {
  const login = await page.request.post('/api/auth/login', { data: { email: 'mayor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  await page.goto('/locations/test-municipality');
  const queue = page.getByRole('region', { name: 'Issues and proposals' });
  await page.locator('summary').filter({ hasText: 'Track local issues' }).click();
  await queue.getByRole('button', { name: 'Needs a response' }).click();
  await queue.getByRole('combobox', { name: 'Issue category', exact: true }).selectOption('broken_lighting');
  const reply = queue.getByRole('link', { name: 'Respond', exact: true });
  await expect(reply).toHaveCount(1);
  await reply.click();
  await expect(page).toHaveURL(/#proposal-progress$/);
  await expect(page.getByRole('button', { name: 'Publish progress' })).toBeVisible();
});

test('location dashboard searches places and returns guests to sign-in', async ({ page }) => {
  await page.goto('/locations/attica');
  const search = page.getByRole('searchbox', { name: 'Find your area' });
  await search.fill('test mun');
  await page.getByRole('link', { name: 'Test Municipality Attica' }).click();
  await expect(page.getByRole('heading', { name: 'Test Municipality', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contact the municipality' })).toBeVisible();
  const content = page.getByLabel('What would you like to see?');
  await content.selectOption('polls');
  await expect(page).toHaveURL(/tab=polls#location-content/);
  await expect(page.locator('#tabpanel-polls')).toBeVisible();
  await content.selectOption('recent');
  await expect(page.locator('#tabpanel-recent')).toBeVisible();
  await page.getByRole('button', { name: 'Report a problem' }).click();
  await expect(page.getByRole('link', { name: 'Sign in to report a problem' })).toBeVisible();
});

test('location dashboard in Greek opens notices and guides residents through address selection', async ({ context, page }, testInfo) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'el', domain: '127.0.0.1', path: '/' }]);
  const login = await page.request.post('/api/auth/login', { data: { email: 'contributor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  await page.route('**/api/geo/search?**', route => route.fulfill({ json: {
    success: true, data: [{ label: 'Οδός Αθηνάς', lat: 37.985, lng: 23.724 }],
  } }));
  await page.goto('/locations/test-municipality');
  const cookies = page.getByRole('button', { name: /Απόρριψη/ }).first();
  if (await cookies.isVisible()) await cookies.click();
  const notice = page.locator('#tabpanel-recent').getByRole('link', { name: 'Town hall hours this week' });
  await expect(notice).toBeInViewport();
  await expect(page.locator('#tabpanel-recent').getByRole('link', { name: 'Improve our local park' })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('municipality-el.png'), scale: 'css' });
  await notice.click();
  await expect(page.locator('#location-announcements')).toBeVisible();
  await page.getByRole('button', { name: 'Αναφορά προβλήματος', exact: true }).click();
  await page.getByLabel('Οδός ή γνωστό σημείο').fill('Αθηνάς');
  await page.getByRole('button', { name: 'Βρες διεύθυνση' }).click();
  await page.getByRole('button', { name: 'Οδός Αθηνάς' }).click();
  await page.getByRole('button', { name: 'Συνέχεια', exact: true }).click();
  await page.getByRole('button', { name: 'Έλεγχος αναφοράς' }).click();
  await expect(page.getByText(/Γράψε τουλάχιστον 5/)).toBeVisible();
  await page.getByRole('button', { name: 'Πίσω', exact: true }).click();
  await expect(page.getByText('Οδός Αθηνάς', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ακύρωση αναφοράς' }).click();
  await expect(page.locator('#location-map')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('location dashboard can review a simulated GPS report without publishing', async ({ context, page }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.985, longitude: 23.724 });
  const login = await page.request.post('/api/auth/login', { data: { email: 'contributor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  let posts = 0;
  await page.route('**/api/suggestions', route => {
    if (route.request().method() === 'POST') posts++;
    return route.abort();
  });
  await page.goto('/locations/test-municipality?map=report#location-map');
  const report = page.getByRole('region', { name: 'Report an issue', exact: true });
  await expect(report.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
  await report.getByRole('button', { name: 'Use my location' }).click();
  await expect(report.getByText('My current location')).toBeVisible();
  await report.getByRole('button', { name: 'Continue', exact: true }).click();
  await report.getByLabel('Title', { exact: true }).fill('Street lighting');
  await report.getByLabel('Description', { exact: true }).fill('A broken lamp by the library.');
  await report.getByLabel('Hide my name').check();
  await report.getByRole('button', { name: 'Review report' }).click();
  await expect(report.getByText(/Your name will be hidden/)).toBeVisible();
  await report.getByRole('button', { name: 'Cancel report' }).click();
  await expect(report).toHaveCount(0);
  expect(posts).toBe(0);
});
