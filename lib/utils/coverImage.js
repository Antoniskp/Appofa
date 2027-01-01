export function safeCoverUrl(value) {
  const url = value?.trim() || '';
  if (/^\/(?![/\\])/.test(url)) return url;
  try {
    return /^https?:$/.test(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

// Inspect a small sample. A uniformly dark or white photograph alone is not a band.
export function hasBlankBand(pixels, width, height) {
  // Check coarse tiles too, so a partially decoded corner can trigger a warning.
  const tiles = new Array(8 * 8).fill(0);
  const rows = new Array(height).fill(0);
  const columns = new Array(width).fill(0);
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4;
    const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
    let flag = 0;
    if (pixels[offset + 3] < 12) flag = 1;
    else if (Math.max(r, g, b) < 18) flag = 2;
    else if (Math.min(r, g, b) > 247) flag = 4;
    else if (Math.abs(r - 128) < 3 && Math.abs(g - 128) < 3 && Math.abs(b - 128) < 3) flag = 8;
    else flag = 16;
    const x = i % width;
    const y = Math.floor(i / width);
    rows[y] |= flag;
    columns[x] |= flag;
    tiles[Math.floor(y * 8 / height) * 8 + Math.floor(x * 8 / width)] |= flag;
  }
  const isBlank = flag => [1, 2, 4, 8].includes(flag);
  if (tiles.some((flag, i) => isBlank(flag) && i % 8 < 7 &&
    tiles[i + 1] === flag && tiles[i + 8] === flag && tiles[i + 9] === flag &&
    tiles.some(other => other !== flag))) return true;

  return [rows, columns].some(lines => {
    let count = 0;
    return lines.some((line, i) => {
      count = lines[i - 1] === line ? count + 1 : 1;
      return isBlank(line) && count >= lines.length * 0.045 &&
        lines.some(other => other !== line);
    });
  });
}

export function inspectCover(image) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const result = { width, height, low: width < 1280 || height < 720, clipped: Math.abs(width / height - 16 / 9) > 0.05 };
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, 160, 90);
    result.band = hasBlankBand(context.getImageData(0, 0, 160, 90).data, 160, 90);
  } catch {
    // Cross-origin images can display even when the browser disallows pixel access.
    result.restricted = true;
  }
  return result;
}

export function cropArea(width, height, { x, y, zoom }) {
  const w = Math.min(width, height * 16 / 9) / zoom;
  const h = w * 9 / 16;
  return { left: (width - w) * x / 100, top: (height - h) * y / 100, w, h };
}

export async function cropFile(image, settings) {
  const area = cropArea(image.naturalWidth, image.naturalHeight, settings);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(Math.min(area.w, 1600)));
  canvas.height = Math.max(1, Math.round(canvas.width * 9 / 16));
  canvas.getContext('2d').drawImage(image, area.left, area.top, area.w, area.h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.95));
  if (!blob) throw new Error('Crop failed');
  return new File([blob], blob.type === 'image/webp' ? 'cover.webp' : 'cover.png', { type: blob.type });
}
