/* global document, window */
const { test, expect } = require('@playwright/test');
const { homeMap, nav, politicalWidget, profile } = require('../messages/en.json');
const { submitPasswordLogin } = require('./helpers/password-auth');
const { countMapPoints } = require('./helpers/map');

async function selectMapLayer(section, layer, labels = homeMap) {
  const picker = section.getByRole('combobox', { name: labels.layers, exact: true });
  if (await picker.isVisible()) {
    await picker.selectOption(layer);
    await expect(picker).toHaveValue(layer);
    return;
  }
  const label = layer === 'parliamentarians' ? labels.political : labels[layer];
  const button = section.getByRole('group', { name: labels.layers, exact: true }).getByRole('button', { name: label, exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', domain: '127.0.0.1', path: '/' }]);
  await context.addInitScript(() => {
    localStorage.setItem('appofa_country_entry_decision_v1', 'stay');
    localStorage.setItem('gdpr_consent', JSON.stringify({ necessary: true, analytics: false, functional: false, timestamp: Date.now() }));
  });
});

test('homepage local map shows nearby activity using device location', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.98456, longitude: 23.72567, accuracy: 10 });
  await page.goto('/map?layer=issues');
  const area = page.waitForRequest(request => request.url().includes('/api/locations/map-activity?')
    && request.url().includes('detail=true'));
  await page.getByRole('button', { name: 'Near me', exact: true }).click();
  const bounds = new URL((await area).url()).searchParams;
  expect(Number(bounds.get('north'))).toBeGreaterThan(37.98456);
  expect(Number(bounds.get('south'))).toBeLessThan(37.98456);
  expect(Number(bounds.get('east'))).toBeGreaterThan(23.72567);
  expect(Number(bounds.get('west'))).toBeLessThan(23.72567);
});

test('homepage local map keeps navigation menus above the map search', async ({ page }, testInfo) => {
  await page.goto('/map?layer=issues');
  const search = page.getByRole('searchbox', { name: homeMap.search, exact: true });
  await expect(search).toBeVisible();
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: nav.bottom_participate, exact: true }).click();
    const sheet = page.getByRole('dialog', { name: nav.bottom_participate_sheet_title, exact: true });
    await expect(sheet).toBeVisible();
    await expect.poll(() => search.evaluate(input => {
      const { x, y, width, height } = input.getBoundingClientRect();
      return !input.closest('.home-map').contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);
    await sheet.getByRole('button', { name: nav.bottom_participate_close, exact: true }).click();
  } else {
    await page.getByRole('button', { name: nav.more, exact: true }).click();
    const menu = page.locator('#desktop-nav-more-menu');
    await expect(menu).toBeVisible();
    await expect.poll(() => menu.evaluate(panel => {
      const menu = panel.getBoundingClientRect();
      const search = document.querySelector('.home-map input[type="search"]').getBoundingClientRect();
      const left = Math.max(menu.left, search.left);
      const right = Math.min(menu.right, search.right);
      const top = Math.max(menu.top, search.top);
      const bottom = Math.min(menu.bottom, search.bottom);
      return left < right && top < bottom && panel.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
    })).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  await search.click();
  await expect(search).toBeFocused();
});

test('homepage local map uses a saved district until a voter declaration determines it', async ({ page }, testInfo) => {
  const manualDistrict = 'gr-electoral-arta';
  const locationTab = '/profile#location-politics';
  const districtText = profile.electoral_district;
  const automaticDescription = districtText.resolved.replace('{district}', 'Α΄ Αθηνών');

  await page.goto('/login?next=%2Fprofile');
  await submitPasswordLogin(page, `district-${testInfo.project.name}@example.test`);
  await expect(page).toHaveURL('/profile');
  await page.getByRole('button', { name: profile.tab_location_politics, exact: true }).click();
  await expect(page).toHaveURL(locationTab);

  const profileDistrict = page.getByRole('combobox', { name: districtText.label, exact: true });
  const save = page.getByRole('button', { name: profile.save_changes, exact: true });
  await expect(profileDistrict).toHaveValue('');
  await expect(profileDistrict).toHaveAccessibleDescription(districtText.no_home_location);
  await profileDistrict.selectOption(manualDistrict);
  await save.click();
  await expect(page.getByText(profile.updated_successfully, { exact: true })).toBeVisible();

  await page.reload();
  await expect(profileDistrict).toHaveValue(manualDistrict);
  await expect(profileDistrict).toHaveAccessibleDescription(districtText.manual);

  const politicalMap = page.getByRole('region', { name: homeMap.political, exact: true });
  const mapDistrict = politicalMap.getByRole('combobox', { name: politicalWidget.districtSelect, exact: true });
  const districtLink = politicalMap.getByRole('link', { name: politicalWidget.exploreDistrict });
  await page.goto('/');
  await expect(mapDistrict).toHaveValue('district-arta');
  await expect(districtLink).toHaveAttribute('href', '/map?layer=political&district=district-arta');

  await page.goto(locationTab);
  await expect(profileDistrict).toHaveValue(manualDistrict);
  await profileDistrict.selectOption({ label: districtText.automatic });
  await save.click();
  await expect(page.getByText(profile.updated_successfully, { exact: true })).toBeVisible();

  await page.reload();
  await expect(profileDistrict).toHaveValue('');
  await expect(profileDistrict).toHaveAccessibleDescription(districtText.no_home_location);
  await page.goto('/');
  await expect(mapDistrict).toHaveValue('');

  const csrf = (await page.context().cookies()).find(cookie => cookie.name === 'csrf_token').value;
  const declaration = await page.request.post('/api/auth/municipal-declarations', {
    headers: { 'x-csrf-token': csrf },
    data: { kind: 'voter', action: 'declare', id: null, locationId: 3, accepted: true },
  });
  await expect(declaration).toBeOK();
  await page.goto(locationTab);
  await expect(page.getByText(automaticDescription, { exact: true })).toBeVisible();
  await expect(profileDistrict).toHaveCount(0);
  await page.goto('/');
  await expect(mapDistrict).toHaveValue('district-athens-a');
  await expect(districtLink).toHaveAttribute('href', '/map?layer=political&district=district-athens-a');
});

test('homepage local map widget opens the shared political layer with its selected district', async ({ page }, testInfo) => {
  await page.route('**/api/persons?**', route => route.fulfill({ json: { success: true, data: {
    profiles: [{ id: 1001, slug: 'test-athens-mp', firstNameNative: 'Anna', lastNameNative: 'Example', constituency: { slug: 'gr-electoral-athens-a' } }], pagination: { totalPages: 1 },
  } } }));
  await page.route('**/api/electoral-districts/candidates?**', route => route.fulfill({ json: { success: true, data: {
    registrations: [{ id: 501, districtId: 'district-athens-a', electionCycle: '2027', partyName: 'Community party', slogan: 'Listen to residents', consultationCommitment: 'I will consult residents monthly and publish my responses.', candidate: { firstNameNative: 'Maria', lastNameNative: 'Example', username: 'maria-example' } }], pagination: { totalPages: 1 },
  } } }));
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Political map', exact: true });
  await section.scrollIntoViewIfNeeded();
  const map = section.getByRole('region', { name: politicalWidget.mapLabel, exact: true });
  const search = section.getByRole('searchbox', { name: politicalWidget.findDistrict });
  const picker = section.getByRole('combobox', { name: politicalWidget.districtSelect });
  const close = section.getByRole('button', { name: politicalWidget.closePreview });
  await expect(section.getByRole('group', { name: 'Map content' })).toHaveCount(0);
  await expect(map).toBeVisible();
  await expect(close).toHaveCount(0);
  await map.locator('path.leaflet-interactive').first().dispatchEvent('click');
  await expect(close).toBeVisible();
  await close.click();
  await expect(picker).toHaveValue('');
  await expect(picker).toBeFocused();

  await search.fill('Αθηνών');
  await section.getByRole('button', { name: `Α΄ Αθηνών ${politicalWidget.districtResult}`, exact: true }).click();
  const preview = section.getByRole('region', { name: 'Α΄ Αθηνών', exact: true });
  await expect(picker).toHaveValue('district-athens-a');
  await expect(preview.getByRole('link', { name: 'Meet MP Anna Example', exact: true })).toBeVisible();
  await expect(preview.getByRole('link', { name: 'Meet candidate Maria Example', exact: true })).toBeVisible();
  const mapBox = await map.boundingBox();
  const previewBox = await preview.boundingBox();
  if (testInfo.project.name === 'mobile') {
    expect(previewBox.y).toBeGreaterThanOrEqual(mapBox.y + mapBox.height - 1);
  } else {
    expect(previewBox.y + previewBox.height).toBeLessThan(mapBox.y + mapBox.height);
    const highlighted = map.locator('path[fill="#bc8868"]');
    await expect.poll(async () => {
      const bounds = await highlighted.boundingBox();
      return bounds && bounds.width > 0 && bounds.x + bounds.width < previewBox.x;
    }).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await section.screenshot({ path: testInfo.outputPath('political-widget-district-preview.png') });

  await preview.locator('summary').filter({ hasText: politicalWidget.planShared }).click();
  await expect(preview.getByText(politicalWidget.candidateStatement, { exact: true })).toBeVisible();
  await expect(preview.getByText('I will consult residents monthly and publish my responses.', { exact: true })).toBeVisible();
  await preview.getByRole('link', { name: politicalWidget.exploreDistrict }).click();
  await expect(page).toHaveURL(/\/map\?layer=political&district=district-athens-a/);
  await expect(page.getByRole('heading', { name: 'Explore the map', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Anna Example Independent', exact: true })).toBeVisible();
});

test('homepage local map keeps the layout fixed across layers and candidate filters', async ({ page }, testInfo) => {
  await page.route('**/api/electoral-districts/candidates?**', route => route.fulfill({ json: { success: true, data: {
    registrations: [
      { id: 501, districtId: 'district-athens-a', electionCycle: '2027', partyName: 'Community party', slogan: 'Listen to residents', platform: 'Consult residents on local projects.', candidate: { firstNameNative: 'Maria', lastNameNative: 'Example' } },
      { id: 502, districtId: 'district-athens-a', electionCycle: '2023', candidate: { firstNameNative: 'Past campaign' } },
    ], pagination: { totalPages: 1 },
  } } }));
  await page.goto('/map?layer=political&district=district-athens-a');
  const section = page.getByRole('region', { name: 'Explore the map', exact: true });
  const layout = () => section.locator('.home-map').evaluate(frame => {
    const elements = [frame, frame.querySelector('[type="search"]'), frame.querySelector('.leaflet-container'), frame.querySelector('aside'), frame.lastElementChild];
    if (!elements.every(Boolean)) return null;

    const origin = frame.getBoundingClientRect();
    return elements.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x - origin.x, y - origin.y, width, height].map(Math.round);
    });
  });
  let initialLayout;
  await expect.poll(async () => {
    initialLayout = await layout();
    return initialLayout;
  }).not.toBeNull();
  const electoral = section.getByRole('complementary', { name: 'People by electoral district' });
  await electoral.getByRole('button', { name: 'Candidates', exact: true }).click();
  await expect(page.locator('a[href^="/candidate-registrations/"]')).toHaveCount(2);
  await electoral.getByRole('combobox', { name: 'Election cycle', exact: true }).selectOption('2027');
  await expect(page.locator('a[href^="/candidate-registrations/"]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Maria Example/ })).toContainText('Consult residents on local projects.');
  const aboutCandidates = electoral.locator('summary').filter({ hasText: 'About these candidates' });
  await aboutCandidates.click();
  await expect(electoral.getByText(/Approved parliamentary registrations/)).toBeVisible();
  await expect.poll(layout).toEqual(initialLayout);
  await aboutCandidates.click();
  await section.screenshot({ path: testInfo.outputPath('political-map-candidates.png') });
  for (const layer of ['cameras', 'live', 'news', 'issues', 'polls']) {
    await selectMapLayer(section, layer);
    await expect(page).toHaveURL(new RegExp(`layer=${layer}&district=district-athens-a(?:&lat=|$)`));
    await expect(section.getByRole('region', { name: /^Local activity map:/ })).toBeVisible();
    await expect.poll(layout).toEqual(initialLayout);
  }
  if (testInfo.project.name === 'mobile') {
    await section.getByRole('button', { name: 'Collapse results' }).click();
  }
  await selectMapLayer(section, 'parliamentarians');
  await expect(page).toHaveURL(/layer=political&district=district-athens-a(?:&lat=|$)/);
  if (testInfo.project.name === 'mobile') {
    await expect(section.getByRole('button', { name: 'Show results' })).toHaveAttribute('aria-expanded', 'false');
    await section.getByRole('button', { name: 'Show results' }).click();
  }
  await expect.poll(layout).toEqual(initialLayout);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('homepage local map keeps background tiles visible after expanding and closing', async ({ page }, testInfo) => {
  // Keep the rendering check independent of the tile provider's network status.
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><path fill="#cbd5e1" d="M0 0h256v256H0z"/></svg>',
  }));
  await page.goto('/map?layer=issues');
  const section = page.getByRole('region', { name: 'Explore the map', exact: true });
  await section.scrollIntoViewIfNeeded();
  const map = section.getByRole('region', { name: /^Local activity map:/ });
  const expectVisibleTiles = async () => {
    // A loaded image can still disappear when CSS collapses its width to zero.
    await expect.poll(() => map.locator('img.leaflet-tile-loaded').evaluateAll(tiles => tiles.some(tile => {
      const bounds = tile.getBoundingClientRect();
      const viewport = tile.closest('[role="region"]').getBoundingClientRect();
      return tile.naturalWidth === 256 && bounds.width >= 255 && bounds.height >= 255
        && bounds.right > viewport.left && bounds.left < viewport.right
        && bounds.bottom > viewport.top && bounds.top < viewport.bottom;
    }))).toBe(true);
  };

  await expectVisibleTiles();
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await section.getByRole('button', { name: 'Expand map', exact: true }).click();
    await expectVisibleTiles();
    if (cycle === 0) await section.getByRole('button', { name: 'Close map', exact: true }).click();
    else await page.keyboard.press('Escape');
    await expect(section.getByRole('button', { name: 'Expand map', exact: true })).toBeVisible();
    await expectVisibleTiles();
  }
  await section.screenshot({ path: testInfo.outputPath('homepage-map-after-expanding.png') });
});

test('homepage local map searches areas and shows public issue, vote and camera layers', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/map?layer=issues');
  const section = page.getByRole('region', { name: 'Explore the map', exact: true });
  await section.scrollIntoViewIfNeeded();
  const areas = section.getByRole('list', { name: 'Explore areas', exact: true });
  await expect(areas.getByRole('button', { name: /Attica/ })).toBeVisible();
  await expect(section.locator('.home-map-count')).toHaveCount(1);
  await expect(section.getByRole('region', { name: /^Local activity map:/ })
    .getByRole('button', { name: /Attica, Issues \(\d+\)/i })).toBeVisible();
  await areas.getByRole('button', { name: /Attica/ }).click();
  await expect(section.getByRole('heading', { name: 'Broken light on Oak Street', exact: true })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Rubbish beside the square', exact: true })).toBeVisible();
  // Earlier reporting journeys can add pins close enough to stay grouped even after zooming.
  const issues = await section.locator('[data-home-map-item]').count();
  await expect.poll(() => countMapPoints(section)).toBe(issues);
  const search = section.getByRole('searchbox', { name: 'Search a municipality or area' });
  const mapOffset = () => section.locator('.leaflet-container').evaluate(map =>
    map.getBoundingClientRect().top - map.closest('.home-map').getBoundingClientRect().top);
  const initialMapOffset = await mapOffset();
  await search.fill('Test Municipality');
  const result = section.locator('#home-map-search-results').getByRole('button', { name: /Test Municipality/ });
  await expect(result).toBeVisible();
  expect(await mapOffset()).toBe(initialMapOffset);
  await search.press('Escape');
  await expect(result).toHaveCount(0);
  await search.fill('Test Municip');
  await expect(result).toBeVisible();
  await result.focus();
  await result.press('Enter');
  await expect(section.getByRole('heading', { name: 'Test Municipality', exact: true })).toBeVisible();
  await expect(section.getByRole('link', { name: 'Explore this area', exact: false })).toHaveAttribute('href', '/locations/test-municipality');
  await expect(page).toHaveURL(/layer=issues&area=\d+(?:&lat=|$)/);
  await section.getByRole('group', { name: homeMap.areaLayers }).getByRole('button', { name: /^Votes \(\d+\)$/ }).click();
  await expect(page).toHaveURL(/layer=polls&area=\d+(?:&lat=|$)/);
  await page.reload();
  await expect(section.getByRole('heading', { name: 'Test Municipality', exact: true })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Improve our local park', exact: true })).toBeVisible();
  await expect(section.locator('.map-poll-marker')).toHaveCount(1);
  await expect(section.getByText('Area location — approximate pin', { exact: true })).toBeVisible();
  await selectMapLayer(section, 'cameras');
  await expect(section.getByRole('link', { name: /Browse all cameras/ })).toHaveAttribute('href', '/cameras');
  await expect(section.locator('.map-camera-marker')).toHaveCount(2);
  await expect(section.getByRole('heading', { name: 'Harbour camera', exact: true })).toBeVisible();
  await expect(section.getByText('Temporarily unavailable', { exact: true })).toBeVisible();
  await expect(section.getByRole('link', { name: 'Open Harbour camera', exact: true })).toHaveAttribute('href', 'https://camera.example/harbour');
  await section.locator('.leaflet-marker-icon[title="Harbour camera"]').click();
  await expect(section.locator('.map-camera-marker.is-selected')).toHaveCount(1);
  if (testInfo.project.name === 'mobile') {
    const collapse = section.getByRole('button', { name: 'Collapse results', exact: true });
    await collapse.click();
    await expect(section.getByRole('button', { name: 'Show results', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await section.getByRole('button', { name: 'Show results', exact: true }).click();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await section.locator('img.leaflet-tile-loaded').first().waitFor({ timeout: 5000 }).catch(() => {});
  await section.screenshot({ path: testInfo.outputPath('homepage-local-map.png') });
  await section.getByRole('button', { name: 'All Greece', exact: true }).click();
  await expect(page).toHaveURL(/layer=cameras(?:&lat=|$)/);
  await expect(section.getByRole('heading', { name: 'Greece', exact: true })).toBeVisible();
  await expect.poll(() => countMapPoints(section)).toBe(5);
  await expect(section.getByRole('heading', { name: 'Sidari Corfu' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('homepage local map loads electoral boundaries in Greek without translation errors', async ({ page, context }) => {
  const messages = require('../messages/el.json');
  const labels = messages.homeMap;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /MISSING_MESSAGE|IntlError/.test(message.text())) errors.push(message.text());
  });
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'el', domain: '127.0.0.1', path: '/' }]);
  await page.goto('/map?layer=issues');
  const section = page.getByRole('region', { name: labels.pageTitle, exact: true });
  await section.scrollIntoViewIfNeeded();
  const boundaries = page.waitForResponse(response => new URL(response.url()).pathname === '/api/electoral-districts');
  await selectMapLayer(section, 'parliamentarians', labels);
  const response = await boundaries;
  expect(response.status()).toBe(200);
  expect((await response.json()).features).toHaveLength(59);
  const panel = section.getByRole('complementary', { name: labels.electoral.results, exact: true });
  await expect(panel.getByRole('list', { name: labels.electoral.allDistricts, exact: true }).getByRole('button')).toHaveCount(60);
  await expect(section.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('homepage local map reset restores the Greece overview and its boundaries', async ({ page, context }) => {
  const { homeMap: labels } = require('../messages/el.json');
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'el', domain: '127.0.0.1', path: '/' }]);
  await page.route('**/api/locations/map-activity**', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('locationId') || url.searchParams.has('search')) return route.continue();
    const response = await route.fetch();
    const activity = await response.json();
    activity.areas[0].boundary_geojson = {
      type: 'Polygon',
      coordinates: [[[23.2, 37.6], [24.1, 37.6], [24.1, 38.3], [23.2, 38.3], [23.2, 37.6]]],
    };
    await route.fulfill({ response, json: activity });
  });
  const section = page.getByRole('region', { name: labels.pageTitle, exact: true });
  const reset = section.getByRole('button', { name: labels.reset, exact: true });
  const drawnBoundaries = section.locator('.leaflet-overlay-pane path:not([d="M0 0"])');

  await page.goto('/map?layer=political&district=district-athens-a');
  const district = section.getByRole('combobox', { name: labels.electoral.district, exact: true });
  await expect(district).toHaveValue('district-athens-a');
  await expect(drawnBoundaries.and(section.locator('path[fill="#bc8868"]'))).toBeVisible();
  await reset.click();
  await expect(page).toHaveURL(/\/map\?layer=political(?:&lat=|$)/);
  await expect(district).toHaveValue('');
  await expect(drawnBoundaries).toHaveCount(59);

  await page.goto('/map?layer=issues&area=3');
  await expect(section.getByRole('heading', { name: 'Test Municipality', exact: true })).toBeVisible();
  await expect(drawnBoundaries.first()).toBeVisible();
  await reset.click();
  await expect(page).toHaveURL(/\/map\?layer=issues(?:&lat=|$)/);
  await expect(section.getByRole('heading', { name: 'Greece', exact: true })).toBeVisible();
  await expect(drawnBoundaries.and(section.locator('path.leaflet-interactive'))).toBeVisible();
});

test('homepage local map distinguishes unavailable data from no activity and retries', async ({ page }) => {
  let failing = true;
  await page.route('**/api/locations/map-activity**', route => failing
    ? route.fulfill({ status: 503, json: { success: false } }) : route.continue());
  await page.goto('/map?layer=issues');
  const section = page.getByRole('region', { name: 'Explore the map', exact: true });
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('alert')).toContainText('Map activity could not be loaded.');
  failing = false;
  await section.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(section.getByRole('alert')).toHaveCount(0);
  await expect(section.locator('.home-map-count')).toHaveCount(1);
});

test('homepage local map shows electoral districts and their MPs', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /MISSING_MESSAGE|IntlError/.test(message.text())) errors.push(message.text());
  });
  await page.route('**/api/persons?**', route => route.fulfill({ json: { success: true, data: {
    profiles: [{ id: 1001, slug: 'test-athens-mp', firstNameNative: 'Άννα', lastNameNative: 'Δοκιμή',
      constituency: { slug: 'gr-electoral-athens-a' }, politicalAffiliations: [{ organization: { name: 'Test Party' } }] }],
    pagination: { totalPages: 1 },
  } } }));
  await page.goto('/map?layer=issues');
  const section = page.getByRole('region', { name: 'Explore the map', exact: true });
  await section.scrollIntoViewIfNeeded();
  await selectMapLayer(section, 'parliamentarians');
  const districts = section.getByRole('list', { name: 'All electoral districts', exact: true });
  await expect(districts.getByRole('button')).toHaveCount(60);
  await expect(section.locator('path.leaflet-interactive')).toHaveCount(59);
  await districts.getByRole('button', { name: 'Α΄ Αθηνών 1 MP', exact: true }).click();
  await expect(page).toHaveURL(/layer=political&district=district-athens-a(?:&lat=|$)/);
  await expect(section.getByRole('link', { name: 'Άννα Δοκιμή Test Party', exact: true })).toHaveAttribute('href', '/persons/test-athens-mp');
  await expect(section.getByRole('heading', { name: 'Α΄ Αθηνών', exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'All Greece', exact: true }).click();
  await expect(page).toHaveURL(/layer=political(?:&lat=|$)/);
  // A real Leaflet feature event must select its electoral district.
  await section.locator('path.leaflet-interactive').first().dispatchEvent('click');
  await expect(section.getByRole('heading', { name: 'Αχαΐας', exact: true })).toBeVisible();
  const search = section.getByRole('searchbox', { name: 'Search a district, person or party', exact: true });
  await search.fill('αννα');
  await expect(districts.getByRole('button')).toHaveCount(1);
  await districts.getByRole('button').click();
  await expect(section.getByRole('link', { name: 'Άννα Δοκιμή Test Party', exact: true })).toBeVisible();
  await expect(section.locator('.leaflet-zoom-anim')).toHaveCount(0);
  await expect.poll(async () => {
    const map = await section.locator('.leaflet-container').boundingBox();
    const selected = await section.locator('path[fill="#bc8868"]').boundingBox();
    if (!map || !selected || selected.width < 10 || selected.height < 10) return false;
    const x = selected.x + selected.width / 2, y = selected.y + selected.height / 2;
    return x >= map.x && x <= map.x + map.width && y >= map.y && y <= map.y + map.height;
  }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await section.screenshot({ path: testInfo.outputPath('homepage-electoral-map.png') });
  await selectMapLayer(section, 'issues');
  await expect(section.getByRole('searchbox', { name: 'Search a municipality or area', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('homepage local map shares a selected pin and searches addresses on demand', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let searches = 0;
  await page.route('**/api/geo/search?**', route => {
    searches++;
    return route.fulfill({ json: { success: true, data: [{ label: 'Oak Street 10', lat: 37.985, lng: 23.724 }] } });
  });
  await page.goto('/map?layer=issues&area=3');
  const section = page.locator('.home-map');
  const search = section.getByRole('searchbox');
  await expect(section.getByRole('heading', { name: 'Broken light on Oak Street' })).toBeVisible();
  await search.fill('Oak Street');
  await expect(section.locator('#home-map-search-results').getByText(/Broken light/)).toBeVisible();
  expect(searches).toBe(0);
  await search.press('Enter');
  await section.getByRole('button', { name: 'Oak Street 10' }).click();
  expect(searches).toBe(1);
  const card = section.locator('[data-home-map-item]').filter({ hasText: 'Broken light on Oak Street' });
  await expect.poll(() => section.locator('[data-home-map-item]').count()).toBe(1);
  await card.getByRole('heading').click();
  await section.getByRole('button', { name: homeMap.satellite, exact: true }).click();
  await section.getByRole('button', { name: homeMap.shareView }).click();
  await expect(section.getByText(homeMap.copied)).toBeVisible();
  const url = await page.evaluate(() => window.navigator.clipboard.readText());
  expect(new URL(url).searchParams.get('zoom')).toBe('16');
  await expect(page).toHaveURL(url);
  await page.goto(url);
  await expect(card.locator('[aria-pressed=true]')).toBeVisible();
  await expect(section.getByRole('button', { name: homeMap.satellite, exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (testInfo.project.name === 'mobile') {
    const handle = section.getByRole('button', { name: homeMap.hideResults });
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y - 60);
    await page.mouse.up();
    await section.getByRole('button', { name: homeMap.halfSheet }).click();
  } else {
    await section.getByRole('button', { name: homeMap.hideResults }).click();
    await expect(section.locator('aside')).toBeHidden();
    await section.getByRole('button', { name: homeMap.showResults }).click();
  }
  await expect(card).toBeVisible();
});

test('homepage local map combines filtered layers and restores only explicit defaults', async ({ page }) => {
  await page.goto('/map?layer=issues&area=3');
  const section = page.locator('.home-map');
  await expect(section.getByText('Broken light on Oak Street', { exact: true })).toBeVisible();
  await section.getByRole('button', { name: homeMap.satellite, exact: true }).click();
  await section.getByRole('button', { name: homeMap.options }).click();
  const dialog = page.getByRole('dialog', { name: homeMap.options });
  await dialog.getByRole('checkbox', { name: homeMap.cameras }).check();
  await dialog.getByLabel('Issue category').selectOption('trash');
  await dialog.getByLabel(homeMap.cameraState).selectOption('working');
  await dialog.getByLabel(homeMap.saveDefaults).check();
  await dialog.getByRole('button', { name: homeMap.apply }).click();
  await expect(section.getByRole('heading', { name: 'Harbour camera' })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Rubbish beside the square' })).toBeVisible();
  await expect(section.locator('[data-home-map-item]')).toHaveCount(2);
  await page.goto('/map');
  await expect(page).toHaveURL(/layer=issues&also=cameras&issueType=trash&camera=working(?:&lat=[^&]+&lng=[^&]+&zoom=\d+)?&tile=satellite$/);
  await expect(section.getByRole('button', { name: homeMap.satellite, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/map?layer=polls&area=3');
  await expect(section.getByRole('heading', { name: 'Improve our local park' })).toBeVisible();
  await expect(section.locator('[data-home-map-item]')).toHaveCount(1);
});

test('homepage local map lets signed-in residents report a public point after choosing a municipality', async ({ page }, testInfo) => {
  const login = await page.request.post('/api/auth/login', { data: { email: 'contributor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  await page.goto('/map?layer=issues&area=3');
  const section = page.locator('.home-map');
  await expect(section.getByText('Broken light on Oak Street', { exact: true })).toBeVisible();
  if (testInfo.project.name === 'mobile') await selectMapLayer(section, 'parliamentarians');
  await section.getByRole('button', { name: 'Report an issue' }).click();
  await expect(section.getByRole('button', { name: homeMap.centerPin })).toBeVisible();
  await section.locator('.leaflet-container').click({ position: { x: 135, y: 145 } });
  const dialog = page.getByRole('dialog', { name: 'Report an issue' });
  const publish = dialog.getByRole('button', { name: homeMap.publish });
  await expect(publish).toBeDisabled();
  await dialog.getByRole('combobox', { name: homeMap.municipality, exact: true }).selectOption('3');
  await dialog.getByLabel(homeMap.reportTitle).fill('Damaged street sign');
  await dialog.getByLabel(homeMap.reportBody).fill('Please replace the damaged sign on this corner.');
  const posted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/suggestions'));
  await publish.click();
  const response = await posted;
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  try {
    expect(response.request().postDataJSON()).toMatchObject({ locationId: 3, type: 'problem', visibility: 'public',
      category: 'map_issue', mapLat: expect.any(Number), mapLng: expect.any(Number) });
    await expect(section.getByRole('link', { name: homeMap.publishedReport })).toHaveAttribute('href', '/suggestions/' + data.id);
    await expect(section.getByRole('heading', { name: 'Damaged street sign' })).toBeVisible();
  } finally {
    const csrf = (await page.context().cookies()).find(cookie => cookie.name === 'csrf_token').value;
    const cleanup = await page.request.delete('/api/suggestions/' + data.id, { headers: { 'x-csrf-token': csrf } });
    expect(cleanup.ok()).toBe(true);
  }
});

test('homepage local map reflects camera availability after switching and reloading', async ({ page }) => {
  const login = await page.request.post('/api/auth/login', { data: { email: 'contributor@example.test', password: 'TestPassword123!' } });
  expect(login.ok()).toBe(true);
  const mapUrl = '/map?layer=cameras&area=3&whole=1';
  const card = page.locator('[data-home-map-item]').filter({ hasText: 'Harbour camera' });
  await page.goto(mapUrl);
  await expect(card).toContainText(homeMap.working);
  await page.goto('/cameras');
  const control = page.getByRole('switch', { name: /Harbour camera/ });
  await expect(control).toHaveAttribute('aria-checked', 'true');
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/status'));
  await control.click();
  const response = await saved;
  expect(response.status()).toBe(200);
  try {
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await page.goto(mapUrl);
    await expect(card).toContainText(homeMap.offline);
    const mapSwitch = card.getByRole('switch', { name: /Harbour camera/ });
    await mapSwitch.click();
    await expect(mapSwitch).toHaveAttribute('aria-checked', 'true');
    await page.goto('/cameras');
    await expect(control).toHaveAttribute('aria-checked', 'true');
  } finally {
    const csrf = (await page.context().cookies()).find(cookie => cookie.name === 'csrf_token').value;
    await page.request.put(response.url(), { headers: { 'x-csrf-token': csrf }, data: { isWorking: true } });
  }
});

test('homepage local map opens Corfu webcams without municipality geometry', async ({ page }) => {
  await page.context().route('https://camera.example/**', route => route.fulfill({ body: 'Camera' }));
  await page.goto('/map?layer=cameras');
  const search = page.getByRole('searchbox', { name: homeMap.search, exact: true });
  const results = page.locator('#home-map-search-results');
  await expect(page.getByRole('heading', { name: 'Sidari Corfu' })).toBeVisible();
  await search.fill('Κερκυρα');
  await expect(results.getByRole('button', { name: /Nisaki Corfu/ })).toBeVisible();
  await results.getByRole('button', { name: /Βόρεια Κέρκυρα/ }).click();
  await expect(page.locator('.map-camera-marker')).toHaveCount(3);
  await page.locator('.leaflet-marker-icon[title="Sidari Corfu"]').click();
  await expect(page.locator('.map-camera-marker.is-selected')).toHaveCount(1);
  const card = page.locator('[data-home-map-item]').filter({ hasText: 'Sidari Corfu' });
  const open = card.getByRole('link');
  await expect(open).toHaveAttribute('href', 'https://camera.example/sidari');
  const popup = page.waitForEvent('popup');
  await open.click();
  const stream = await popup;
  await expect(stream).toHaveURL('https://camera.example/sidari');
  await stream.close();
});

test('homepage local map keeps cameras at wide zoom and finds an issue before its pins load', async ({ page }) => {
  await page.goto('/map?layer=cameras&also=issues');
  const section = page.locator('.home-map');
  await expect(section.getByRole('button', { name: /^Attica, Issues \(\d+\)$/ })).toBeVisible();
  await expect(section.getByRole('button', { name: 'Ionian Islands, Issues (0)' })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Harbour camera' })).toBeVisible();
  await expect(section.locator('[data-home-map-item^="issue-"]')).toHaveCount(0);
  await section.getByRole('searchbox').fill('Broken light');
  await section.locator('#home-map-search-results').getByRole('button', { name: /Broken light on Oak Street/ }).click();
  const selected = section.locator('[data-home-map-item^="issue-"] button[aria-pressed=true]');
  await expect(selected).toContainText('Broken light on Oak Street');
  await expect(page).toHaveURL(/zoom=15&marker=issue-\d+/);
  await page.reload();
  await expect(selected).toContainText('Broken light on Oak Street');
});
