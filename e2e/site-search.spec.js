const { test, expect } = require('@playwright/test');
const en = require('../messages/en.json');
const el = require('../messages/el.json');
const ro = require('../messages/ro.json');

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => {
    localStorage.setItem('appofa_country_entry_decision_v1', 'stay');
    localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true, analytics: false, functional: false, timestamp: Date.now() }));
  });
});

test('finds public content from the main navigation and narrows it by location and content type', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: en.siteSearch.title, exact: true }).click();
  await page.getByRole('searchbox', { name: en.siteSearch.queryLabel }).fill('park');
  await page.getByRole('button', { name: en.siteSearch.submit, exact: true }).click();

  const poll = page.getByRole('link', { name: 'Improve our local park' });
  const proposal = page.getByRole('link', { name: 'Broken light on Oak Street' });
  await expect(poll).toHaveAttribute('href', '/polls/1-improve-our-local-park');
  await expect(proposal).toBeVisible();

  await page.getByLabel(en.siteSearch.contentType).selectOption('suggestions');
  await page.getByRole('button', { name: en.siteSearch.location, exact: true }).click();
  await page.getByRole('textbox', { name: en.siteSearch.searchLocations }).fill('Attica');
  await page.getByRole('button', { name: /Attica/ }).click();
  await page.getByRole('button', { name: en.siteSearch.submit, exact: true }).click();
  await expect(page).toHaveURL(/type=suggestions&locationId=2/);
  await expect(proposal).toBeVisible();
  await expect(poll).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel(en.siteSearch.contentType)).toHaveValue('suggestions');
  await expect(page.locator('#site-search-location')).toContainText('Attica');
  await expect(proposal).toBeVisible();
});

test('takes the homepage email updates link to the newsletter signup form', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: en.homeActions.newsletter, exact: true }).click();
  await expect(page).toHaveURL(/\/#newsletter-signup$/);
  const email = page.locator('#newsletter-signup').getByRole('textbox', { name: en.footer.newsletter_email_placeholder });
  await expect(email).toBeInViewport();
  await email.fill('site-search-check@example.test');
  await page.locator('#newsletter-signup').getByRole('button', { name: en.footer.newsletter_submit }).click();
  await expect(page.getByText(en.footer.newsletter_success_generic)).toBeVisible();
});

test('translates the Topics directory and detail controls', async ({ page, context }) => {
  for (const [locale, messages] of [['el', el], ['ro', ro]]) {
    await context.addCookies([{ name: 'NEXT_LOCALE', value: locale, domain: '127.0.0.1', path: '/' }]);
    await page.goto('/topics');
    await expect(page.getByRole('heading', { name: messages.topics.directoryTitle })).toBeVisible();
    await page.getByRole('link', { name: /Public housing/ }).click();
    await expect(page.getByRole('heading', { name: 'Public housing' })).toBeVisible();
    await expect(page.getByRole('link', { name: messages.topics.follow, exact: true })).toBeVisible();
    await expect(page.getByText(messages.topics.emptyPolls, { exact: true })).toBeVisible();
  }
});
