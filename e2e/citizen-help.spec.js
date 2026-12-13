/* global document, window */
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'el', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => {
    localStorage.setItem('appofa_country_entry_decision_v1', 'stay');
    localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true, analytics: false, functional: false }));
  });
});

for (const width of [390, 1280]) {
  test('find and open a citizen guide at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/citizen-help');
    const main = page.getByRole('main');
    const search = main.getByRole('searchbox');
    const cards = main.locator('section a');
    await expect(cards).toHaveCount(22);
    await expect(cards.first()).toBeInViewport({ ratio: 1 });
    await expect(main.locator('summary')).toBeVisible({ visible: width === 390 });
    await expect(main.locator('#reading-section-4')).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('directory.png') });

    if (width === 390) await main.locator('summary').click();
    await main.getByRole('link', { name: /Εργασία & Ασφάλιση/ }).click();
    await expect(page).toHaveURL(/#work$/);
    await expect(main.locator('#work-title')).toBeInViewport();
    if (width === 390) await main.locator('summary').click();

    await search.fill('   ΕΡΓΑΣΙΑΣ  ασεπ ');
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('href', '/citizen-help/job-search');
    await search.fill('ενοικιο');
    await expect(main.locator('section a[href="/rental-guide"]')).toBeVisible();
    await search.fill('ανύπαρκτο');
    await expect(main.getByRole('status')).toHaveText('0 αποτελέσματα');
    await main.getByRole('button', { name: 'Όλοι οι οδηγοί' }).click();
    await expect(cards).toHaveCount(22);
    await expect(search).toBeFocused();
    await search.fill('ιχ');
    await main.getByRole('button', { name: 'Καθαρισμός αναζήτησης' }).click();
    await search.fill('μεταβιβαση αυτοκινητου');
    await cards.click();
    await expect(page).toHaveURL(/\/car-transfer$/);
    const summary = main.getByRole('complementary', { name: 'Με μια ματιά' });
    await expect(summary.locator('time')).toBeVisible();
    await expect(main.locator('summary')).toBeVisible({ visible: width === 390 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('guide.png') });
    await summary.getByRole('link', { name: 'Δικαιολογητικά' }).click();
    await expect(main.locator('#documents h2')).toBeInViewport();
    await main.getByRole('link', { name: 'Βοήθεια Πολίτη', exact: true }).click();
    await expect(page).toHaveURL(/\/citizen-help$/);
  });
}

test('guide summaries have working section targets and dated official links', async ({ page }) => {
  for (const slug of [
    'boat-transfer', 'car-transfer', 'consumer-rights', 'driving-license', 'dypa-unemployment',
    'health-insurance', 'kep-services', 'labor-market', 'property-transfer', 'rental-guide',
    'start-business', 'taxation-guide',
  ]) {
    await page.goto('/' + slug);
    const main = page.getByRole('main');
    await expect(main.locator('a[href="/citizen-help"]')).toBeVisible();
    const summary = main.getByRole('complementary', { name: 'Με μια ματιά' });
    const links = summary.locator('a[href^="#"]');
    await expect(links).toHaveCount(3);
    for (const link of await links.all()) {
      await expect(main.locator(await link.getAttribute('href'))).toHaveCount(1);
    }
    await expect(summary.locator('a[href^="https:"]')).toHaveAttribute('href', /^https:\/\/www\.(gov|kep\.gov|aade|hcg)\.gr\//);
    await expect(summary.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  }
});
