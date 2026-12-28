const { test, expect } = require('@playwright/test');
const en = require('../messages/en.json');
const el = require('../messages/el.json');
const ro = require('../messages/ro.json');
const { submitPasswordLogin } = require('./helpers/password-auth');

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => {
    localStorage.setItem('appofa_country_entry_decision_v1', 'stay');
    localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true, analytics: false, functional: false, timestamp: Date.now() }));
  });
});

async function searchAndFilter(scope) {
  await scope.getByRole('searchbox', { name: en.siteSearch.queryLabel }).fill('park');
  await scope.getByRole('button', { name: en.siteSearch.submit, exact: true }).click();

  const poll = scope.getByRole('link', { name: 'Improve our local park' });
  const proposal = scope.getByRole('link', { name: 'Broken light on Oak Street' });
  await expect(poll).toHaveAttribute('href', '/polls/1-improve-our-local-park');
  await expect(proposal).toBeVisible();

  await scope.getByLabel(en.siteSearch.contentType).selectOption('suggestions');
  await scope.getByRole('button', { name: en.siteSearch.location, exact: true }).click();
  await scope.getByRole('textbox', { name: en.siteSearch.searchLocations }).fill('Attica');
  await scope.getByRole('button', { name: /Attica/ }).click();
  await scope.getByRole('button', { name: en.siteSearch.submit, exact: true }).click();
  await expect(proposal).toBeVisible();
  await expect(poll).toHaveCount(0);
  return proposal;
}

test('finds and filters public content in the main navigation dialog', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: en.siteSearch.title, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: en.siteSearch.title });
  await searchAndFilter(dialog);
  await expect(dialog.locator('#quick-search-location')).toContainText('Attica');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('preserves search page filters and results after reload', async ({ page }) => {
  await page.goto('/search');
  const proposal = await searchAndFilter(page);
  await expect(page).toHaveURL(/type=suggestions&locationId=2/);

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
    await expect(page.getByRole('link', { name: messages.topics.addVideo, exact: true })).toBeVisible();
    await expect(page.getByText(messages.topics.emptyPolls, { exact: true })).toBeVisible();
  }
});

test('publishes a video to the originating topic after signing in', async ({ page }) => {
  const title = 'How public housing works';
  const url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
  await page.route('**/api/link-preview', route => route.fulfill({
    json: { success: true, data: { provider: 'youtube', url, title } },
  }));
  await page.goto('/topics/public-housing');
  await expect(page.getByText(en.topics.emptyVideos, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: en.topics.addVideo, exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await submitPasswordLogin(page, 'contributor@example.test');
  await expect(page).toHaveURL(/\/videos\/new\?topic=public-housing$/);
  await expect(page.getByRole('heading', { name: en.topics.addVideoToTopic.replace('{topic}', 'Public housing') })).toBeVisible();

  await page.getByRole('textbox', { name: new RegExp(en.articles.video_url) }).fill(url);
  await page.getByLabel(en.videos.kind_label).selectOption('educational');
  const extraTags = page.getByRole('combobox', { name: en.videos.tags_mentions, exact: true });
  await extraTags.fill('#rent');
  await extraTags.press('Enter');
  for (const name of ['Public Person', 'Civic Policy Lab']) {
    await extraTags.fill(`@${name}`);
    await page.getByRole('option').filter({ hasText: name }).click();
  }
  const published = page.waitForResponse(response => response.url().endsWith('/api/articles') && response.request().method() === 'POST');
  await page.getByRole('button', { name: en.articles.publish_video, exact: true }).click();
  const response = await published;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON().tags).toEqual(['housing policy', 'rent']);
  const { data: { article } } = await response.json();
  expect(article.linkedPeople.map(person => person.slug)).toEqual(['public-person']);
  expect(article.linkedOrganizations.map(org => org.slug)).toEqual(['civic-policy-lab']);

  await expect(page).toHaveURL(/\/topics\/public-housing$/);
  await expect(page.getByRole('link', { name: title, exact: true })).toHaveAttribute('href', /^\/videos\/\d+-how-public-housing-works$/);
});
