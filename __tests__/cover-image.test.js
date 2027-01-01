const { cropArea, hasBlankBand, safeCoverUrl } = require('../lib/utils/coverImage');

test('crop uses 16:9 at the requested zoom and focal position', () => {
  expect(cropArea(1600, 1200, { x: 50, y: 50, zoom: 1 })).toEqual({ left: 0, top: 150, w: 1600, h: 900 });
  expect(cropArea(1600, 900, { x: 100, y: 0, zoom: 2 })).toEqual({ left: 800, top: 0, w: 800, h: 450 });
});

test('allows web URLs and site paths, rejecting unsafe schemes and network paths', () => {
  for (const url of ['/images/example.png', 'https://example.org/a.jpg']) expect(safeCoverUrl(url)).toBe(url);
  for (const url of ['//example.org', 'javascript:alert(1)', 'data:text/html,test', '/\\example.org']) expect(safeCoverUrl(url)).toBe('');
});

test('detects missing bottom rows, black side bars and blank strips inside the image', () => {
  const pixels = new Uint8ClampedArray(100 * 100 * 4).fill(200);
  expect(hasBlankBand(pixels, 100, 100)).toBe(false);
  for (let y = 75; y < 100; y++) pixels.fill(0, (y * 100 + 75) * 4, (y + 1) * 100 * 4);
  expect(hasBlankBand(pixels, 100, 100)).toBe(true);
  pixels.fill(200).fill(0, 90 * 100 * 4);
  expect(hasBlankBand(pixels, 100, 100)).toBe(true);
  pixels.fill(200);
  for (let i = 0; i < 100; i++) {
    for (let x = 0; x < 8; x++) pixels.set([5, 5, 5, 255], (i * 100 + x) * 4);
  }
  expect(hasBlankBand(pixels, 100, 100)).toBe(true);
  pixels.fill(200).fill(255, 40 * 100 * 4, 50 * 100 * 4);
  expect(hasBlankBand(pixels, 100, 100)).toBe(true);
  expect(hasBlankBand(pixels.fill(0), 100, 100)).toBe(false);
});
