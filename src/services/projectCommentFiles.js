const { execFile } = require('node:child_process');
const multer = require('multer');
const { Comment, CommentFile, MunicipalProject } = require('../models');
const { processMediaImage } = require('./imageProcessingService');

const parse = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  limits: { fileSize: 5 * 1024 * 1024, files: 7, fields: 4, fieldSize: 40000 },
}).array('files', 7);

exports.upload = (req, res, next) => parse(req, res, error => {
  if (!error) return next();
  res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: 'Invalid attachment or upload limit exceeded.' });
});

function reject() {
  throw Object.assign(new Error('Invalid project attachment or upload limit exceeded.'), { status: 400 });
}

// Set PROJECT_CLAMDSCAN to the clamdscan executable to require a clean scan.
// Stream bytes via stdin so neither filenames nor user input become arguments.
async function scan(buffer) {
  const executable = process.env.PROJECT_CLAMDSCAN;
  if (!executable) return;
  await new Promise((resolve, fail) => {
    const unavailable = () => fail(Object.assign(new Error('Attachment scanner unavailable.'), { status: 503 }));
    const child = execFile(executable, ['--no-summary', '-'], { timeout: 15000, windowsHide: true }, error => {
      if (!error) resolve();
      else if (error.code === 1) fail(Object.assign(new Error('Attachment rejected.'), { status: 400 }));
      else unavailable();
    });
    child.stdin.on('error', unavailable);
    child.stdin.end(buffer);
  });
}

exports.prepare = async (files, entityType) => {
  if (entityType !== 'project') reject();
  const pdfs = files.filter(file => file.mimetype === 'application/pdf').length;
  if (pdfs > 2 || files.length - pdfs > 5 || files.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) reject();
  const result = [];
  for (const file of files) {
    await scan(file.buffer);
    if (file.mimetype === 'application/pdf') {
      const text = file.buffer.toString('latin1');
      if (!/^%PDF-\d\.\d[\r\n]/.test(text) || !/startxref\s+\d+\s+%%EOF\s*$/.test(text.slice(-1024)) ||
          /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia|AA|XFA)\b/i.test(text.replace(/#([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))))) reject();
      const name = file.originalname.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\.pdf$/i, '').trim().slice(0, 100);
      result.push({ metadata: { type: 'pdf', name: (name || 'document') + '.pdf' }, data: file.buffer });
    } else {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) reject();
      try {
        const image = await processMediaImage(file.buffer, { claimedMimeType: file.mimetype });
        result.push({ metadata: { type: 'photo' }, data: image.variants.articleCover.buffer });
      } catch { reject(); }
    }
  }
  return result;
};

exports.download = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const missing = () => res.sendStatus(404);
  const { id, slot } = req.params;
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647 || !/^[0-6]$/.test(slot)) return missing();
  const comment = await Comment.findOne({ where: { id, entityType: 'project', status: 'visible' } });
  const metadata = comment?.attachments?.[slot];
  if (!metadata || !await MunicipalProject.findOne({ where: { id: comment.entityId, isPublished: true } })) return missing();
  const file = await CommentFile.findOne({ where: { commentId: id, slot } });
  if (!file) return missing();
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "sandbox; default-src 'none'");
  if (metadata.type === 'pdf') res.attachment(metadata.name);
  res.type(metadata.type === 'pdf' ? 'application/pdf' : 'image/webp').send(file.data);
};
