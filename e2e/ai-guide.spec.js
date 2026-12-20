/* global window, document */
const { test, expect } = require('@playwright/test');

for (const [locale, width] of [['el', 390], ['en', 1280], ['ro', 360]]) {
  test(`AI guide personalizes prompts and shares a clean URL in ${locale}`, async ({ page, context }) => {
    const text = require(`../app/(statics)/contribute/ai/${locale}.json`);
    await context.addCookies([{ name: 'NEXT_LOCALE', value: locale, domain: '127.0.0.1', path: '/' }]);
    await page.addInitScript(() => {
      localStorage.setItem('appofa_country_entry_decision_v1', 'stay');
      localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true, analytics: false, functional: false, timestamp: new Date().toISOString() }));
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => {
        if (window.blockCopy) throw new Error('Clipboard disabled');
        window.copiedPrompt = value;
      } } });
      Object.defineProperty(navigator, 'share', { value: async data => { window.sharedGuide = data; } });
    });
    await page.setViewportSize({ width, height: 844 });
    const card = page.locator('img[src*="/ai-community."][src$=".png"]');
    await page.goto('/contribute');
    await expect(card).toBeVisible();
    await expect.poll(() => card.evaluate(image => image.naturalWidth)).toBe(1200);
    await page.goto('/contribute/ai?place=Καλαμάτα');
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect.poll(() => card.evaluate(image => image.naturalWidth)).toBe(1200);
    const guideHeader = page.locator('header').filter({ has: card });
    await expect(guideHeader.getByText(text.intro, { exact: true })).toBeVisible();
    await expect(guideHeader.locator('a[download]')).toHaveCount(0);
    const area = page.getByLabel(text.place);
    await expect(area).toHaveValue('Καλαμάτα');
    const copy = page.getByRole('button', { name: text.copy, exact: true });
    const walkthrough = page.getByText(text.how, { exact: true });
    await expect(page.getByText(text.browser)).toBeVisible();
    await walkthrough.click();
    await copy.first().click();
    expect(await page.evaluate(() => window.copiedPrompt)).toBe(text.browserTask);
    await walkthrough.click();
    await copy.first().click();
    await expect(page.getByText(text.copied).filter({ visible: true })).toHaveCount(1);
    expect(await page.evaluate(() => window.copiedPrompt)).toBe(
      [`${text.area} «Καλαμάτα».`, text.tasks[0][1], text.rules].join('\n\n')
    );
    await page.getByRole('button', { name: text.share }).click();
    expect(await page.evaluate(() => window.sharedGuide.url)).toBe('https://appofasi.gr/contribute/ai');
    await expect(page.getByText(text.voice)).toBeVisible();
    await expect(page.getByRole('link', { name: text.write })).toHaveAttribute('href', '/my-news?create=1');
    for (const [label, task] of text.nationalTasks) {
      const summary = page.getByText(label, { exact: true });
      await summary.click();
      await copy.last().click();
      expect(await page.evaluate(() => window.copiedPrompt)).toBe([task, text.rules].join('\n\n'));
      await summary.click();
    }
    const app = page.locator('#app');
    await expect(app.getByRole('link', { name: text.feedback })).toHaveAttribute('href', '/feedback');
    await expect(app.getByRole('link', { name: text.security })).toHaveAttribute('href', 'https://github.com/Antoniskp/Appofa/security/advisories/new');
    for (const [label, task] of text.appTasks) {
      const summary = app.getByText(label, { exact: true });
      await summary.click();
      await app.getByRole('button', { name: text.copy, exact: true }).click();
      expect(await page.evaluate(() => window.copiedPrompt)).toBe([task, text.appRules].join('\n\n'));
      await summary.click();
    }
    await area.fill('');
    await page.evaluate(() => { window.blockCopy = true; });
    const [label, task] = text.tasks.at(-1);
    const summary = page.getByText(label, { exact: true });
    const localTask = page.locator('details').filter({ has: summary });
    await summary.click();
    await localTask.getByRole('button', { name: text.copy, exact: true }).click();
    await expect(localTask.locator('textarea[readonly]')).toHaveValue([text.ask, task, text.rules].join('\n\n'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
