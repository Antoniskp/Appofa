jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
jest.mock('../src/models', () => ({}));
jest.mock('../src/services/imageProcessingService', () => ({}));
const { execFile } = require('node:child_process');
const { prepare } = require('../src/services/projectCommentFiles');

const pdf = {
  buffer: Buffer.from('%PDF-1.4\nstartxref\n9\n%%EOF'),
  size: 25, originalname: 'Σχέδιο.pdf', mimetype: 'application/pdf',
};
const original = process.env.PROJECT_CLAMDSCAN;
afterEach(() => {
  if (original === undefined) delete process.env.PROJECT_CLAMDSCAN;
  else process.env.PROJECT_CLAMDSCAN = original;
  jest.clearAllMocks();
});

test.each([[0, 200], [1, 400], [2, 503]])('configured scanner exit %i', async (code, status) => {
  process.env.PROJECT_CLAMDSCAN = 'clamdscan';
  const end = jest.fn();
  execFile.mockImplementationOnce((path, args, options, done) => {
    process.nextTick(() => done(code ? { code } : null));
    return { stdin: { on: jest.fn(), end } };
  });
  const result = prepare([pdf], 'project');
  if (status === 200) expect((await result)[0].metadata.name).toBe(pdf.originalname);
  else await expect(result).rejects.toMatchObject({ status });
  expect(end).toHaveBeenCalledWith(pdf.buffer);
});

test('rejects excess files, oversized requests and other comment types before processing', async () => {
  await expect(prepare([pdf, pdf, pdf], 'project')).rejects.toMatchObject({ status: 400 });
  await expect(prepare(Array(6).fill({ mimetype: 'image/png', size: 1 }), 'project')).rejects.toMatchObject({ status: 400 });
  await expect(prepare([{ ...pdf, size: 11000000 }], 'project')).rejects.toMatchObject({ status: 400 });
  await expect(prepare([pdf], 'article')).rejects.toMatchObject({ status: 400 });
  expect(execFile).not.toHaveBeenCalled();
});
