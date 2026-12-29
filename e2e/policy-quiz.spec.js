/* global localStorage */
const { test, expect } = require('@playwright/test');
const { submitPasswordLogin } = require('./helpers/password-auth');
const { policyQuiz: t } = require('../messages/en.json');

test('the public quiz samples sourced parties in the selected country, reports evidence and does not cast guest votes', async ({ page, browser }, testInfo) => {
  const options = { baseURL: testInfo.project.use.baseURL };
  const admin = await browser.newContext(options);
  const setupPage = await admin.newPage();
  try {
    await admin.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
    await admin.addInitScript(() => localStorage.setItem('appofa_country_entry_decision_v1', 'stay'));
    await setupPage.goto('/login');
    await submitPasswordLogin(setupPage, 'author@example.test');
    await expect(setupPage).not.toHaveURL(/\/login/);
    const cookie = (await admin.cookies()).find(c => c.name === 'csrf_token');
    expect(cookie).toBeTruthy();
    const headers = { 'x-csrf-token': cookie.value };
    const metadata = await setupPage.request.get('/api/positions/metadata');
    const housing = (await metadata.json()).data.categories.find(c => c.slug === 'housing');
    const educationResponse = await setupPage.request.post('/api/positions/categories', { headers, data: { name: 'Quiz evidence education', slug: 'quiz-evidence-education' } });
    expect(educationResponse.ok()).toBeTruthy();
    const categoryResponse = await setupPage.request.get('/api/positions/metadata');
    const education = (await categoryResponse.json()).data.categories.find(c => c.name === 'Quiz evidence education');
    const makeParty = async (name, countryCode) => {
      const response = await setupPage.request.post('/api/organizations', { headers, data: { name, type: 'party', countryCode, isPublic: true } });
      expect(response.ok()).toBeTruthy();
      return (await response.json()).data.organization;
    };
    const first = await makeParty('Quiz Evidence Party', 'GR');
    const second = await makeParty('Quiz Small Party', 'GR');
    const cyprus = await makeParty('Quiz Cyprus Party', 'CY');
    const makePosition = async (org, title, categoryId) => {
      const response = await setupPage.request.post('/api/positions/organizations/' + org.id, { headers, data: { title, body: 'A verified policy description.', explanation: 'A plain explanation.', categoryId, topicIds: [], attribution: 'sourced', sources: [{ provider: 'Test source', sourceUrl: 'https://example.org/programme' }] } });
      expect(response.ok()).toBeTruthy();
      const id = (await response.json()).data.revisionId;
      const published = await setupPage.request.post('/api/positions/revisions/' + id + '/publish', { headers, data: { sourcesVerified: true } });
      expect(published.ok()).toBeTruthy();
    };
    await makePosition(first, 'Quiz housing measure', housing.id);
    await makePosition(first, 'Quiz education measure', education.id);
    await makePosition(first, 'Quiz rental measure', housing.id);
    await makePosition(second, 'Quiz small party measure', housing.id);
    await makePosition(cyprus, 'Quiz Cyprus measure', housing.id);
  } finally { await admin.close(); }
  await page.context().addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }, { name: 'appofa_directory_country', value: 'GR', domain: '127.0.0.1', path: '/' }]);
  await page.context().addInitScript(() => localStorage.setItem('appofa_country_entry_decision_v1', 'stay'));
  await page.goto('/quiz');
  const dismiss = page.getByRole('button', { name: 'Reject Non-Essential', exact: true });
  if (await dismiss.isVisible()) await dismiss.click();
  const quiz = page.locator('#policy-vote');
  await expect(quiz.getByRole('button', { name: t.agree, exact: true })).toBeVisible();
  const progress = quiz.getByRole('progressbar');
  await expect(progress).toHaveAttribute('max', '4');
  const revealed = [];
  for (let index = 0; index < 4; index++) {
    await quiz.getByRole('button', { name: t.agree, exact: true }).click();
    const publisher = quiz.getByText(/^Position attributed to /);
    await expect(publisher).toBeVisible();
    revealed.push(await publisher.textContent());
    await expect(quiz.getByRole('link', { name: t.source })).toHaveAttribute('href', 'https://example.org/programme');
    await quiz.getByRole('button', { name: index === 3 ? t.see_results : t.next, exact: true }).click();
  }
  expect(new Set(revealed.slice(0, 2)).size).toBe(2);
  expect(revealed.every(name => !name.includes('Cyprus'))).toBeTruthy();
  await expect(quiz.getByText('100%', { exact: true })).toHaveCount(1);
  await expect(quiz.getByText(t.limited_evidence, { exact: true })).toHaveCount(1);
  await quiz.getByRole('button', { name: t.continue_round }).click();
  await expect(quiz.getByText(t.no_more_round_questions)).toBeVisible();
  await expect(quiz.getByText('100%', { exact: true })).toHaveCount(1);
  const results = await page.request.get('/api/positions?pool=quiz&countryCode=GR');
  expect((await results.json()).data.positions.every(row => row.support === 0)).toBeTruthy();
});
