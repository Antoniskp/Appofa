const express = require('express');
const request = require('supertest');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { compileFunction } = require('node:vm');
const districts = require('../config/map-data/electoral-districts.metadata.json').electoralDistricts;

const app = express();
// Exercise the real backend registry: production nginx bypasses Next API routes.
require('../src/routes')(app);

test('the backend serves every electoral boundary to signed-out visitors', async () => {
  const response = await request(app).get('/api/electoral-districts').expect(200);
  expect(response.headers['content-type']).toMatch(/^application\/geo\+json/);
  expect(response.headers['cache-control']).toContain('public, max-age=3600');
  const geojson = JSON.parse(response.text);
  expect(geojson.type).toBe('FeatureCollection');
  expect(geojson.features.map(feature => feature.properties.id).sort()).toEqual(districts.map(district => district.id).sort());
  expect(geojson.features.every(feature => ['Polygon', 'MultiPolygon'].includes(feature.geometry.type))).toBe(true);
});

test('the backend supports conditional requests for electoral boundaries', async () => {
  const initial = await request(app).get('/api/electoral-districts').expect(200);
  expect(initial.headers.etag).toBeTruthy();
  await request(app).get('/api/electoral-districts').set('If-None-Match', initial.headers.etag).expect(304);
});

test('the electoral boundaries are available from a release under .deploy', async () => {
  const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'appofa-electoral-map-'));
  try {
    const release = path.join(tempDirectory, '.deploy', 'releases', 'release.test');
    const mapDirectory = path.join(release, 'config', 'map-data');
    fs.mkdirSync(mapDirectory, { recursive: true });
    fs.copyFileSync(require.resolve('../config/map-data/electoral-districts.geojson'), path.join(mapDirectory, 'electoral-districts.geojson'));

    const route = require.resolve('../src/routes/electoralMapRoutes');
    const routeModule = { exports: {} };
    // Keep the real router and dependencies, with the same __dirname layout as the VPS.
    const evaluateRoute = compileFunction(fs.readFileSync(route, 'utf8'), ['require', 'module', '__dirname']);
    evaluateRoute(createRequire(route), routeModule, path.join(release, 'src', 'routes'));

    const deployedApp = express();
    deployedApp.use('/api/electoral-districts', routeModule.exports);
    const result = await request(deployedApp).get('/api/electoral-districts').expect(200);
    expect(JSON.parse(result.text).features).toHaveLength(districts.length);
  } finally {
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
});
