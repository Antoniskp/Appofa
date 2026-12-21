const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const fallback = fs.readFileSync(path.join(__dirname, '../public/502.html'), 'utf8');

for (const [status, width] of [[502, 390], [503, 1280], [504, 320]]) {
  test(`outage page recovers from HTTP ${status} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    const requests = [];
    let online = false;
    // Simulate the status inserted by Nginx SSI, without an application server.
    const html = fallback.replace(/<!--# echo var="status".*?-->/, String(status));
    await page.route('https://outage.test/**', route => {
      requests.push(route.request().method());
      return route.fulfill({
        status: online ? 200 : status,
        contentType: 'text/html',
        body: online ? 'Recovered' : html,
      });
    });

    const url = 'https://outage.test/news?page=2#latest';
    await page.goto(url);
    await expect(page.locator('#code')).toHaveText(String(status));
    await expect(page.locator('#estimate')).toContainText('1–2 λεπτά');
    await expect(page.locator('#retry')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByText('English').click();
    await expect(page.locator('#estimate')).toContainText('1–2 minutes');
    const fact = await page.locator('#fact').innerText();
    await page.clock.runFor(20000);
    await expect(page.locator('#fact')).not.toHaveText(fact);

    await page.getByText('Pause', { exact: true }).click();
    await page.clock.runFor(65000);
    expect(requests).toEqual(['GET']);
    await page.getByText('Resume').click();
    await page.clock.runFor(40000);
    await expect(page.locator('#timer')).toHaveText(/Checking again in (60|59|58)″/);
    expect(requests).toEqual(['GET', 'HEAD']);

    online = true;
    if (status === 502) await page.getByText('Try again').click();
    else await page.clock.runFor(60000);
    await expect(page.locator('body')).toHaveText('Recovered');
    await expect(page).toHaveURL(url);
    expect(requests).toEqual(['GET', 'HEAD', 'HEAD', 'GET']);
  });
}
