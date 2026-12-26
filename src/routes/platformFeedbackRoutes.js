const verifiedEmail = require('../middleware/verifiedEmail');
const express = require('express');
const { col, literal, Op, UniqueConstraintError } = require('sequelize');
const sequelize = require('../config/database');
const { PlatformFeedback, PlatformFeedbackVote } = require('../models/PlatformFeedback');
const { types, statuses, reviewGroups, limits } = require('../../config/platformFeedback.json');
const auth = require('../middleware/auth');
const optionalAuth = require('../middleware/optionalAuth');
const checkRole = require('../middleware/checkRole');
const csrf = require('../middleware/csrfProtection');
const { apiLimiter, authVoteLimiter, createLimiter } = require('../middleware/rateLimiter');

const router = express.Router();
const admin = checkRole('admin');
const publicWhere = { published: true, isPrivate: false };
const publicFields = ['id', 'type', 'title', 'details', 'status', 'createdAt'];
const reviewFields = [...publicFields, 'sourcePath', 'isPrivate', 'published'];
const pageSize = 20;
const maxInt = 2147483647;
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function readSourcePath(value) {
  if (typeof value !== 'string' || !/^\/(?!\/)[^?#\\\s]*$/u.test(value) ||
      value.length > limits.sourcePath || /[\p{Cc}]/u.test(value)) return null;
  return value;
}

function serialize(row, fields, voted = false) {
  return {
    ...Object.fromEntries(fields.map(field => [field, row.get(field)])),
    voteCount: Number(row.get('voteCount') || 0),
    voted,
  };
}

async function list(req, res, where, fields, review = false) {
  const { type, status, sort, page = '1' } = req.query;
  const pageNumber = Number(page);
  const groupedStatuses = review && typeof status === 'string' && Object.hasOwn(reviewGroups, status)
    ? reviewGroups[status]
    : null;
  if ((type && !types.includes(type)) || (status && !statuses.includes(status) && !groupedStatuses) ||
      (sort && !['top', 'newest', ...(review ? ['oldest'] : [])].includes(sort)) || typeof page !== 'string' ||
      !/^[1-9]\d*$/.test(page) || pageNumber > 100000) {
    return res.status(400).json({ message: 'Invalid feedback filters.' });
  }
  const count = literal('(SELECT COUNT(*) FROM "PlatformFeedbackVotes" WHERE "feedbackId" = "PlatformFeedback"."id")');
  const direction = sort === 'oldest' ? 'ASC' : 'DESC';
  const order = [['createdAt', direction], ['id', direction]];
  if (sort === 'top') order.unshift([col('voteCount'), 'DESC']);
  const statusFilter = groupedStatuses?.length > 1 ? { [Op.in]: groupedStatuses } : status;
  const filters = { ...where, ...(type && { type }), ...(status && { status: statusFilter }) };
  if (review && req.query.summary === 'true') {
    const { count, rows } = await PlatformFeedback.findAndCountAll({ where: filters, attributes: ['createdAt'], order: [['createdAt', 'ASC']], limit: 1 });
    return res.json({ total: count, oldestAt: rows[0]?.createdAt ?? null });
  }
  const rows = await PlatformFeedback.findAll({
    where: filters,
    attributes: [...fields, [count, 'voteCount']],
    order,
    offset: (pageNumber - 1) * pageSize,
    limit: pageSize + 1,
  });
  const items = rows.slice(0, pageSize);
  const votes = req.user && items.length
    ? await PlatformFeedbackVote.findAll({
      attributes: ['feedbackId'], where: { userId: req.user.id, feedbackId: items.map(row => row.id) },
    })
    : [];
  const voted = new Set(votes.map(vote => vote.feedbackId));
  return res.json({
    items: items.map(row => serialize(row, fields, voted.has(row.id))),
    hasMore: rows.length > pageSize,
  });
}

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/', optionalAuth, apiLimiter, (req, res) => list(req, res, publicWhere, publicFields));
router.get('/mine', auth, apiLimiter, (req, res) => list(req, res, { authorId: req.user.id }, reviewFields));
router.get('/review', auth, admin, apiLimiter, (req, res) => list(req, res, {}, reviewFields, true));

function verifyPublicFeedback(req, res, next) {
  return req.body?.isPrivate === true ? next() : verifiedEmail(req, res, next);
}

router.post('/', auth, createLimiter, csrf, verifyPublicFeedback, async (req, res) => {
  const { requestId, type, isPrivate, sourcePath } = req.body || {};
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';
  const path = readSourcePath(sourcePath);
  if (typeof requestId !== 'string' || !uuidV4.test(requestId) || !types.includes(type) ||
      !title || title.length > limits.title || details.length > limits.details ||
      typeof isPrivate !== 'boolean' || (sourcePath != null && !path) ||
      (req.body?.details != null && typeof req.body.details !== 'string') ||
      title.includes('\0') || details.includes('\0')) {
    return res.status(400).json({ message: 'Invalid feedback submission.' });
  }

  const authorId = req.user.id;
  try {
    const row = await PlatformFeedback.create({
      authorId, requestId, type, title, details, isPrivate, sourcePath: path,
    });
    return res.status(201).json({ item: serialize(row, reviewFields) });
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error;
    const row = await PlatformFeedback.findOne({ where: { authorId, requestId } });
    if (!row) throw error;
    return res.json({ item: serialize(row, reviewFields) });
  }
});

router.param('id', (_req, res, next, id) => {
  if (!/^[1-9]\d*$/.test(id) || Number(id) > maxInt) return res.status(404).json({ message: 'Feedback not found.' });
  return next();
});

router.put('/:id/vote', auth, apiLimiter, authVoteLimiter, csrf, verifiedEmail, async (req, res) => {
  const { voted } = req.body || {};
  if (typeof voted !== 'boolean') return res.status(400).json({ message: 'Invalid vote.' });

  const result = await sequelize.transaction(async transaction => {
    const row = await PlatformFeedback.findOne({
      where: { id: req.params.id, ...publicWhere }, transaction, lock: transaction.LOCK.UPDATE,
    });
    if (!row) return null;
    const where = { feedbackId: row.id, userId: req.user.id };
    if (voted) {
      // The feedback lock also serializes voting and publication changes.
      const existingVote = await PlatformFeedbackVote.findOne({ where, transaction });
      if (!existingVote) await PlatformFeedbackVote.create(where, { transaction });
    } else {
      await PlatformFeedbackVote.destroy({ where, transaction });
    }
    return { voted, voteCount: await PlatformFeedbackVote.count({ where: { feedbackId: row.id }, transaction }) };
  });
  if (!result) return res.status(404).json({ message: 'Feedback not found.' });
  return res.json(result);
});

router.patch('/:id/review', auth, admin, apiLimiter, csrf, verifiedEmail, async (req, res) => {
  const { status, published } = req.body || {};
  if (!statuses.includes(status) || typeof published !== 'boolean' || (status === 'pending' && published)) {
    return res.status(400).json({ message: 'Invalid review settings.' });
  }
  const row = await PlatformFeedback.findByPk(req.params.id);
  if (!row) return res.status(404).json({ message: 'Feedback not found.' });
  if (row.isPrivate && published) return res.status(400).json({ message: 'Private feedback cannot be published.' });

  // Write both fields together, including when only one changed in the admin form.
  const [updated] = await PlatformFeedback.update({ status, published }, { where: { id: row.id } });
  if (!updated) return res.status(404).json({ message: 'Feedback not found.' });
  return res.json({ status, published });
});

router.delete('/:id', auth, admin, apiLimiter, csrf, async (req, res) => {
  await PlatformFeedback.destroy({ where: { id: req.params.id } });
  return res.status(204).end();
});

module.exports = router;
