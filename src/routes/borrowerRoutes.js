const router = require('express').Router();
const { fn, col } = require('sequelize');
const Membership = require('../models/BorrowerMembership');
const auth = require('../middleware/auth');
const optionalAuth = require('../middleware/optionalAuth');
const csrf = require('../middleware/csrfProtection');
const { apiLimiter, authVoteLimiter } = require('../middleware/rateLimiter');
const { groups, priorities, bands, minimum } = require('../../lib/borrowers.json');

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

async function overview(req, res) {
  const rows = await Membership.findAll({
    attributes: ['servicer', 'priority', 'band', [fn('COUNT', col('userId')), 'total']],
    group: ['servicer', 'priority', 'band'], raw: true,
  });
  const mine = req.user ? await Membership.findAll({
    where: { userId: req.user.id }, attributes: ['servicer', 'priority', 'band'], raw: true,
  }) : [];

  // Never expose cross-tabulations or small counts, even to group members.
  const summary = groups.map(servicer => {
    const entries = rows.filter(row => row.servicer === servicer);
    function count(field, value) {
      const n = entries.reduce((sum, row) =>
        sum + (!field || row[field] === value ? Number(row.total) : 0), 0);
      return n >= minimum ? n : null;
    }
    return {
      servicer, members: count(),
      votes: priorities.map(key => count('priority', key)),
      reports: bands.map((_, index) => count('band', index)),
      membership: mine.find(row => row.servicer === servicer) || null,
    };
  });
  res.json({ summary });
}

router.get('/', apiLimiter, optionalAuth, overview);
router.put('/:servicer', apiLimiter, auth, authVoteLimiter, csrf, async (req, res) => {
  const { servicer } = req.params;
  const { priority, band } = req.body || {};
  if (!groups.includes(servicer) || (priority !== null && !priorities.includes(priority)) ||
      (band !== null && (!Number.isInteger(band) || band < 0 || band >= bands.length)) ||
      Object.keys(req.body || {}).some(key => !['priority', 'band'].includes(key))) {
    return res.status(400).json({ message: 'Invalid membership.' });
  }
  await Membership.upsert({ userId: req.user.id, servicer, priority, band });
  return overview(req, res);
});
router.delete('/:servicer', apiLimiter, auth, csrf, async (req, res) => {
  await Membership.destroy({ where: { userId: req.user.id, servicer: req.params.servicer } });
  return overview(req, res);
});

module.exports = router;
