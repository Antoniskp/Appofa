jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../src/models', () => ({ Article: require('../src/models/Article') }));
jest.mock('../src/controllers/linkPreviewController', () => ({
  validateAndParseUrl: url => ({ urlObj: new URL(url), provider: 'tiktok' }),
  buildPreview: jest.fn(),
}));
jest.mock('../src/services/storage', () => ({
  getStorageAdapter: jest.fn(),
}));

const sharp = require('sharp');
const axios = require('axios');
const { Article } = require('../src/models');
const { getStorageAdapter } = require('../src/services/storage');
const { buildPreview } = require('../src/controllers/linkPreviewController');
const { recoverCover } = require('../src/jobs/tiktokCoverScheduler');

const fresh = 'https://p16-common-sign.tiktokcdn-eu.com/test.jpg';
const storage = {
  saveFile: jest.fn(async ({ storageKey }) => ({ url: '/uploads/' + storageKey })),
  inspectFile: jest.fn(),
};
let article;

beforeAll(async () => {
  await Article.sync();
  await Article.sequelize.query('PRAGMA foreign_keys = OFF');
  const data = await sharp({ create: { width: 10, height: 20, channels: 3, background: 'red' } }).jpeg().toBuffer();
  axios.get.mockResolvedValue({ data });
  getStorageAdapter.mockReturnValue(storage);
});
afterAll(() => Article.sequelize.close());

beforeEach(async () => {
  jest.clearAllMocks();
  buildPreview.mockResolvedValue({ thumbnailUrl: fresh });
  article = await Article.create({
    title: 'Video test', type: 'video', status: 'published', authorId: 1,
    sourceProvider: 'tiktok', sourceUrl: 'https://vm.tiktok.com/abc/',
    sourceMeta: { videoKind: 'news', thumbnailUrl: fresh },
  });
});

test('stores a local WebP, skips existing files and restores missing ones', async () => {
  await recoverCover(article);
  expect(buildPreview).not.toHaveBeenCalled();
  expect((await sharp(storage.saveFile.mock.calls[0][0].buffer).metadata()).format).toBe('webp');
  await article.reload();
  expect(article.sourceMeta).toEqual({
    videoKind: 'news', thumbnailUrl: expect.stringMatching(/^\/uploads\/tiktok-covers\/[a-f0-9]{64}\.webp$/),
  });
  storage.inspectFile.mockResolvedValueOnce({ size: 100 }).mockResolvedValueOnce({ size: 0 });
  await recoverCover(article);
  expect(storage.saveFile).toHaveBeenCalledTimes(1);
  await recoverCover(article);
  expect(storage.saveFile).toHaveBeenCalledTimes(2);
});

test('refreshes expired URLs without requesting them', async () => {
  await article.update({ sourceMeta: { thumbnailUrl: fresh + '?x-expires=1' } });
  await recoverCover(article);
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.get).toHaveBeenCalledWith(fresh, expect.objectContaining({ maxRedirects: 0 }));
});

test('a failed refresh leaves metadata intact for a retry', async () => {
  axios.get.mockRejectedValueOnce(new Error('expired'));
  buildPreview.mockResolvedValueOnce({ thumbnailUrl: 'https://invalid.example/cover' });
  await expect(recoverCover(article)).rejects.toThrow('Unsupported TikTok image host');
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect((await article.reload()).sourceMeta.thumbnailUrl).toBe(fresh);
  await recoverCover(article);
  expect(storage.saveFile).toHaveBeenCalledTimes(1);
});

test('does not overwrite a concurrent edit', async () => {
  await Article.update({ sourceMeta: { title: 'Edited' }, updatedAt: new Date(1000) },
    { where: { id: article.id }, silent: true });
  await recoverCover(article);
  expect((await article.reload()).sourceMeta).toEqual({ title: 'Edited' });
});
