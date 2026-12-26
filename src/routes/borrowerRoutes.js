const router = require('express').Router();
const { validPublication } = require('../services/borrowerObservatory');
const Membership = require('../models/BorrowerMembership');
const verifiedEmail = require('../middleware/verifiedEmail');
const auth = require('../middleware/auth');
const optionalAuth = require('../middleware/optionalAuth');
const csrf = require('../middleware/csrfProtection');
const { apiLimiter, authVoteLimiter } = require('../middleware/rateLimiter');
const { groups, priorities, bands } = require('../../lib/borrowers.json');

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

async function overview(req, res) {
  const mine = req.user ? await Membership.findAll({
    where: { userId: req.user.id }, attributes: ['servicer', 'priority', 'band', 'publication'],
  }) : [];

  const choices = mine.map(item => {
    const row = item.get({ plain: true });
    if (!row.publication) delete row.publication;
    return row;
  });

  // Pause all shared counts, independently of group size or recent changes.
  // Keep the response shape for older clients, without querying other members.
  const summary = groups.map(servicer => ({
    servicer,
    members: null,
    votes: priorities.map(() => null),
    reports: bands.map(() => null),
    membership: choices.find(row => row.servicer === servicer) || null,
  }));
  res.json({ summary });
}

router.get('/', apiLimiter, optionalAuth, overview);
function verifyVoteOrPublication(req, res, next) {
  return req.body?.priority != null || req.body?.publication != null
    ? verifiedEmail(req, res, next) : next();
}

router.put('/:servicer', apiLimiter, auth, authVoteLimiter, csrf, verifyVoteOrPublication, async (req, res) => {
  const { servicer } = req.params;
  const { priority, band, publication = null } = req.body || {};
  if (!groups.includes(servicer) || (priority !== null && !priorities.includes(priority)) ||
      (band !== null && (!Number.isInteger(band) || band < 0 || band >= bands.length)) ||
      (publication !== null && (band === null || !validPublication(publication))) ||
      Object.keys(req.body || {}).some(key => !['priority', 'band', 'publication'].includes(key))) {
    return res.status(400).json({ message: 'Invalid membership.' });
  }
  await Membership.upsert({ userId: req.user.id, servicer, priority, band, publication });
  return overview(req, res);
});
router.delete('/:servicer', apiLimiter, auth, csrf, async (req, res) => {
  await Membership.destroy({ where: { userId: req.user.id, servicer: req.params.servicer } });
  return overview(req, res);
});

module.exports = router;
