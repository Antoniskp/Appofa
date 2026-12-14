const { test, expect } = require('@playwright/test');
const { finance: t } = require('../messages/en.json').organizations;

test('record private spending and publish a party funding entry separately', async ({ context, page }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => localStorage.setItem('appofa_country_entry_decision_v1', 'stay'));
  const login = await page.request.post('/api/auth/login', { data: { email: 'author@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  const profile = '/organizations/civic-policy-lab?tab=tab_finances';
  await page.goto(profile);
  const dismiss = page.getByRole('button', { name: 'Reject Non-Essential', exact: true });
  if (await dismiss.isVisible()) await dismiss.click();
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: t.title }) }).last();
  const add = panel.getByRole('button', { name: t.add });
  async function record(kind, amount, description, publish = false) {
    await add.click();
    await panel.getByRole('combobox').selectOption(kind);
    await panel.getByLabel(t.amount).fill(amount);
    await panel.getByLabel(t.description).fill(description);
    if (publish) {
      await panel.getByLabel(t.publish).check();
      page.once('dialog', dialog => dialog.accept());
    }
    await panel.getByRole('button', { name: t.save }).click();
    await expect(panel.getByText(description, { exact: true })).toBeVisible();
  }
  await record('expense', '10,55', 'Private hosting bill');
  await record('income', '0', 'No other revenue');
  await expect(panel.locator('dl')).toContainText('-€10.55');
  await page.setViewportSize({ width: 375, height: 812 });
  await record('stateFunding', '20', 'Public grant', true);
  await page.reload();
  await expect(panel.locator('dl')).toContainText('€9.45');
  await context.clearCookies({ name: 'auth_token' });
  await page.reload();
  await expect(panel.getByText('Public grant')).toBeVisible();
  await expect(panel.getByText('Private hosting bill')).toHaveCount(0);
  await expect(add).toHaveCount(0);
});
